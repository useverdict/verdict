import type { Expression, Operator, RelationalPlan } from "@useverdict/engine/internal";

/**
 * Eliminates dead columns from non-recursive set-semantics helper definitions
 * when no consumer ever reads those columns in a projection, predicate, join,
 * antijoin, or reachability descriptor.
 */
export function pruneDeadProjections(plan: RelationalPlan): RelationalPlan {
  if (!plan.definitions.length) return plan;

  const usedPositions = new Map<string, Set<number>>();
  const recursiveDefs = new Set(plan.definitions.filter((d) => d.region !== null).map((d) => d.id));
  const pinnedDefs = new Set<string>(recursiveDefs);

  // Pin every definition referenced by auxiliary proof or reachability sources.
  for (const aux of [plan.proofSource, plan.reachabilitySource]) {
    if (!aux) continue;
    for (const def of aux.definitions) {
      pinnedDefs.add(def.id);
    }
  }

  const markExprCols = (expr: Expression, target: Set<string>): void => {
    if (expr.kind === "column") target.add(expr.column);
    else if (expr.kind === "term-type") markExprCols(expr.value, target);
  };

  /** Collect column IDs actually read by `op` and its ancestors, propagating back to references. */
  const collectUsed = (op: Operator, requiredCols: ReadonlySet<string>): boolean => {
    let grew = false;
    const visit = (node: Operator, req: ReadonlySet<string>): void => {
      switch (node.kind) {
        case "reference": {
          let used = usedPositions.get(node.definition);
          if (!used) {
            used = new Set<number>();
            usedPositions.set(node.definition, used);
          }
          node.columns.forEach((col, i) => {
            if (req.has(col.id) && !used!.has(i)) {
              used!.add(i);
              grew = true;
            }
          });
          break;
        }
        case "project": {
          const innerReq = new Set<string>();
          for (const v of node.values) {
            if (req.has(v.column.id)) markExprCols(v.value, innerReq);
          }
          visit(node.input, innerReq);
          break;
        }
        case "select": {
          const innerReq = new Set<string>(req);
          if (node.predicate.kind === "type" || node.predicate.kind === "literal-set")
            markExprCols(node.predicate.value, innerReq);
          else {
            markExprCols(node.predicate.left, innerReq);
            markExprCols(node.predicate.right, innerReq);
          }
          visit(node.input, innerReq);
          break;
        }
        case "join": {
          const innerReq = new Set<string>(req);
          const rightCaptured = new Set<string>();
          collectFreeExprCols(node.right, rightCaptured);
          for (const c of rightCaptured) innerReq.add(c);
          visit(node.left, innerReq);
          visit(node.right, req);
          break;
        }
        case "union": {
          const neededIdx = new Set<number>();
          node.columns.forEach((col, i) => {
            if (req.has(col.id)) neededIdx.add(i);
          });
          for (const inp of node.inputs) {
            const branchReq = new Set<string>();
            inp.columns.forEach((col, i) => {
              if (neededIdx.has(i)) branchReq.add(col.id);
            });
            visit(inp, branchReq);
          }
          break;
        }
        case "anti": {
          const innerReq = new Set<string>(req);
          for (const c of node.correlation) innerReq.add(c);
          collectFreeExprCols(node.inner, innerReq);
          visit(node.input, innerReq);
          visit(node.inner, new Set());
          break;
        }
        case "exists":
          visit(node.input, new Set());
          break;
        case "reachability-check": {
          const invReq = new Set<string>([
            node.invocation.start.id,
            ...node.invocation.key.map((c) => c.id),
            ...node.invocation.context.map((c) => c.id),
            ...node.outputs.map((o) => o.key.id),
          ]);
          visit(node.invocation.input, invReq);
          for (const e of node.edges) {
            const edgeReq = new Set<string>([e.from.id, e.to.id]);
            for (const c of e.input.columns) edgeReq.add(c.id);
            visit(e.input, edgeReq);
          }
          for (const t of node.terminals) {
            const termReq = new Set<string>([t.node.id]);
            for (const c of t.input.columns) termReq.add(c.id);
            visit(t.input, termReq);
          }
          break;
        }
        default:
          break;
      }
    };
    visit(op, requiredCols);
    return grew;
  };

  // Root outputs are all required.
  collectUsed(plan.root, new Set(plan.root.columns.map((c) => c.id)));
  // Pinned definitions keep all their columns.
  for (const def of plan.definitions) {
    if (pinnedDefs.has(def.id)) {
      const all = new Set(def.columns.map((c) => c.id));
      collectUsed(def.input, all);
      for (const clause of def.clauses) collectUsed(clause.input, all);
      usedPositions.set(def.id, new Set(def.columns.map((_, i) => i)));
    }
  }
  // Propagate used positions to a fixpoint regardless of definition ordering.
  for (;;) {
    let changed = false;
    for (const def of plan.definitions) {
      if (pinnedDefs.has(def.id)) continue;
      const used = usedPositions.get(def.id);
      if (!used || !used.size) continue;
      const req = new Set<string>();
      def.columns.forEach((col, idx) => {
        if (used.has(idx)) req.add(col.id);
      });
      if (collectUsed(def.input, req)) changed = true;
    }
    if (!changed) break;
  }

  // Decide which non-recursive set-semantics definitions can drop dead columns.
  const keptIndices = new Map<string, readonly number[]>();
  for (const def of plan.definitions) {
    if (pinnedDefs.has(def.id) || def.input.semantics !== "set" || def.columns.length === 0)
      continue;
    const used = usedPositions.get(def.id);
    if (!used || used.size === def.columns.length || used.size === 0) continue;
    if (def.input.kind !== "project") continue;
    const kept = [...used].sort((a, b) => a - b);
    keptIndices.set(def.id, kept);
  }

  if (!keptIndices.size) return plan;

  const rewriteOp = (op: Operator): Operator => {
    switch (op.kind) {
      case "reference": {
        const kept = keptIndices.get(op.definition);
        if (!kept) return op;
        return {
          ...op,
          columns: kept.map((i) => op.columns[i]),
        };
      }
      case "project": {
        const input = rewriteOp(op.input);
        return input === op.input ? op : { ...op, input };
      }
      case "select": {
        const input = rewriteOp(op.input);
        return input === op.input ? op : { ...op, input, columns: input.columns };
      }
      case "join": {
        const left = rewriteOp(op.left);
        const right = rewriteOp(op.right);
        return left === op.left && right === op.right
          ? op
          : { ...op, left, right, columns: [...left.columns, ...right.columns] };
      }
      case "union": {
        const inputs = op.inputs.map(rewriteOp);
        return inputs.every((inp, i) => inp === op.inputs[i]) ? op : { ...op, inputs };
      }
      case "anti": {
        const input = rewriteOp(op.input);
        const inner = rewriteOp(op.inner);
        return input === op.input && inner === op.inner
          ? op
          : { ...op, input, inner, columns: input.columns };
      }
      case "exists": {
        const input = rewriteOp(op.input);
        return input === op.input ? op : { ...op, input };
      }
      default:
        return op;
    }
  };

  const nextDefinitions = plan.definitions.map((def) => {
    const rewrittenInput = rewriteOp(def.input);
    const kept = keptIndices.get(def.id);
    if (!kept || rewrittenInput.kind !== "project") {
      return rewrittenInput === def.input ? def : { ...def, input: rewrittenInput };
    }
    const prunedProject: Operator = {
      ...rewrittenInput,
      columns: kept.map((i) => rewrittenInput.columns[i]),
      values: kept.map((i) => rewrittenInput.values[i]),
    };
    return {
      ...def,
      columns: kept.map((i) => def.columns[i]),
      input: prunedProject,
    };
  });

  return {
    ...plan,
    root: rewriteOp(plan.root),
    definitions: nextDefinitions,
  };
}

function collectFreeExprCols(op: Operator, out: Set<string>): void {
  const visitExpr = (expr: Expression) => {
    if (expr.kind === "column") out.add(expr.column);
    else if (expr.kind === "term-type") visitExpr(expr.value);
  };
  switch (op.kind) {
    case "project":
      for (const v of op.values) visitExpr(v.value);
      collectFreeExprCols(op.input, out);
      break;
    case "select":
      if (op.predicate.kind === "type" || op.predicate.kind === "literal-set")
        visitExpr(op.predicate.value);
      else {
        visitExpr(op.predicate.left);
        visitExpr(op.predicate.right);
      }
      collectFreeExprCols(op.input, out);
      break;
    case "join":
      collectFreeExprCols(op.left, out);
      collectFreeExprCols(op.right, out);
      break;
    case "union":
      for (const inp of op.inputs) collectFreeExprCols(inp, out);
      break;
    case "anti":
      for (const c of op.correlation) out.add(c);
      collectFreeExprCols(op.input, out);
      collectFreeExprCols(op.inner, out);
      break;
    case "exists":
      collectFreeExprCols(op.input, out);
      break;
    default:
      break;
  }
}

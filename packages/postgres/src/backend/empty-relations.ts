import type { ContextDeclaration } from "@useverdict/engine";
import { declaredContextTags } from "./context-array.js";
import type { Operator, RelationalPlan } from "@useverdict/engine/internal";
import { mappedSources, matchesContextFact } from "./fact-sources.js";
import type { ContextFact } from "./fact-sources.js";
import type { PostgresFactSource } from "./config.js";

type Definition = RelationalPlan["definitions"][number];

/**
 * Simplify execution operators using the catalog and request fact shape.
 * Retained proof sources and recursive regions use their own execution descriptors.
 */
export function pruneEmptyRelations(
  plan: RelationalPlan,
  sources: readonly PostgresFactSource[],
  context: readonly ContextFact[] = [],
  declarations: readonly ContextDeclaration[] = [],
): RelationalPlan {
  const retained = [
    ...(plan.proofSource?.definitions ?? []),
    ...(plan.reachabilitySource?.definitions ?? []),
  ];
  const opaque = new Set(retained.map(({ id }) => id));
  const definitions = new Map(plan.definitions.map((definition) => [definition.id, definition]));
  const semantic = new Map(
    [
      ...plan.semantic.definitions,
      ...(plan.proofSource?.semantic.definitions ?? []),
      ...(plan.reachabilitySource?.semantic.definitions ?? []),
    ].map((definition) => [definition.id, definition]),
  );
  const noSources = new Map<string, boolean>();
  const rewritten = new Map<string, Definition>();

  function rewriteDefinition(definition: Definition): Definition {
    if (definition.region !== null || opaque.has(definition.id)) return definition;
    const existing = rewritten.get(definition.id);
    if (existing) return existing;
    // Treat an in-progress reference as opaque. Recursive working rows have separate descriptors.
    rewritten.set(definition.id, definition);
    const input = rewrite(definition.input);
    const result = input === definition.input ? definition : { ...definition, input };
    rewritten.set(definition.id, result);
    return result;
  }

  function rewrite(op: Operator): Operator {
    switch (op.kind) {
      case "scan": {
        let absent = noSources.get(op.definition);
        if (absent === undefined) {
          const definition = semantic.get(op.definition);
          absent =
            definition !== undefined &&
            definition.edb !== "unresolved" &&
            !mappedSources(definition, sources).length &&
            declaredContextTags(definition, declarations) === undefined &&
            !context.some((fact) => matchesContextFact(definition, fact));
          noSources.set(op.definition, absent);
        }
        return absent ? empty(op) : op;
      }
      case "reference": {
        const definition = definitions.get(op.definition);
        if (!definition || definition.region !== null || opaque.has(definition.id)) return op;
        return rewriteDefinition(definition).input.kind === "empty" ? empty(op) : op;
      }
      case "select":
      case "project":
      case "exists": {
        const input = rewrite(op.input);
        return input.kind === "empty" ? empty(op) : input === op.input ? op : { ...op, input };
      }
      case "join": {
        const left = rewrite(op.left);
        const right = rewrite(op.right);
        return left.kind === "empty" || right.kind === "empty"
          ? empty(op)
          : left === op.left && right === op.right
            ? op
            : { ...op, left, right };
      }
      case "anti": {
        const input = rewrite(op.input);
        if (input.kind === "empty") return empty(op);
        const inner = rewrite(op.inner);
        if (inner.kind === "empty")
          return projectColumns(
            op,
            input,
            op.columns.map(({ id }) => id),
          );
        return input === op.input && inner === op.inner ? op : { ...op, input, inner };
      }
      case "union": {
        const inputs = op.inputs.map(rewrite).filter((input) => input.kind !== "empty");
        if (!inputs.length) return empty(op);
        if (inputs.length === 1 && op.inputs.length > 1) {
          const [input] = inputs;
          // UNION still deduplicates when every other arm is empty.
          return projectColumns(
            op,
            input,
            input.columns.map(({ id }) => id),
          );
        }
        return inputs.length === op.inputs.length &&
          inputs.every((input, i) => input === op.inputs[i])
          ? op
          : { ...op, inputs };
      }
      default:
        return op;
    }
  }

  const root = rewrite(plan.root);
  const inputs = plan.definitions.map(rewriteDefinition);
  return root === plan.root && inputs.every((definition, i) => definition === plan.definitions[i])
    ? plan
    : { ...plan, root, definitions: inputs };
}

/** Preserve the position and shape of a relation whose result has no rows. */
function empty({ id, origins, columns, semantics }: Operator): Operator {
  return { kind: "empty", id, origins, columns, semantics };
}

/** Preserve the parent schema and multiplicity when one input supplies every output row. */
function projectColumns(
  { id, origins, columns, semantics }: Operator,
  input: Operator,
  sourceColumns: readonly string[],
): Operator {
  return {
    kind: "project",
    id,
    origins,
    columns,
    semantics,
    input,
    values: columns.map((column, index) => ({
      column,
      value: { kind: "column", column: sourceColumns[index] },
    })),
  };
}

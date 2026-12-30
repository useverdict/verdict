import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Expr, Model, Solver } from "z3-solver";
import { init, killThreads, Z3_decl_kind } from "z3-solver";

function resolveZ3ModuleOverrides(): {
  overrides: {
    locateFile?: (path: string) => string;
    mainScriptUrlOrBlob?: string;
  };
  cleanup?: () => void;
} {
  const bundledWasm = fileURLToPath(new URL("./z3-built.wasm", import.meta.url));
  const bundledScript = fileURLToPath(new URL("./z3-built.js", import.meta.url));
  const overrides: {
    locateFile?: (path: string) => string;
    mainScriptUrlOrBlob?: string;
  } = {};
  let cleanup: (() => void) | undefined;
  if (existsSync(bundledWasm)) {
    overrides.locateFile = (path: string) => (path === "z3-built.wasm" ? bundledWasm : path);
  }
  if (existsSync(bundledScript)) {
    // Bun's worker loader executes `/$bunfs/` scripts as ESM (without `require`),
    // so materialize the Emscripten pthread script as a `.cjs` file on disk.
    const dir = mkdtempSync(join(tmpdir(), "verdict-z3-"));
    const scriptPath = join(dir, "z3-built.cjs");
    writeFileSync(scriptPath, readFileSync(bundledScript));
    overrides.mainScriptUrlOrBlob = scriptPath;
    cleanup = () => rmSync(dir, { recursive: true, force: true });
  }
  return { overrides, cleanup };
}

/** Solver interface for evaluating SMT-LIB2 verification queries. */
export interface SmtSolver {
  solve(
    input: string,
    constants?: ReadonlyMap<string, string>,
    /** Set to false when only satisfiability is needed. */
    extractWitness?: boolean,
  ): Promise<{
    status: "sat" | "unsat" | "unknown";
    model?: string;
    values?: Record<string, string>;
    facts?: string[];
  }>;
}

/**
 * Default {@link SmtSolver} backed by the bundled `z3-solver` WebAssembly build.
 * Call {@link close} when managing an instance directly so worker threads terminate cleanly.
 */
export class Z3Solver implements SmtSolver {
  private readonly cleanup: (() => void) | undefined;
  private api: ReturnType<typeof init>;
  constructor() {
    const { overrides, cleanup } = resolveZ3ModuleOverrides();
    this.cleanup = cleanup;
    this.api = init(overrides);
  }
  async solve(
    input: string,
    constants?: ReadonlyMap<string, string>,
    extractWitness = true,
  ): ReturnType<SmtSolver["solve"]> {
    const { Context } = await this.api;
    const context = new Context("verification");
    const solver = new context.Solver();
    try {
      solver.set("timeout", 10000);
      solver.fromString(input);
      const status = await solver.check();
      if (status !== "sat" || !extractWitness) return { status };
      try {
        if (!(await preserveWitnesses(solver))) return { status };
        const model = solver.model();
        try {
          return { status, model: model.toString(), ...extractModel(model, constants) };
        } finally {
          model.release();
        }
      } catch {
        // A failure to extract a concrete model does not invalidate satisfiability.
        return { status };
      }
    } finally {
      solver.release();
    }
  }
  async ready() {
    await this.api;
  }
  async close() {
    try {
      const api = await this.api;
      await killThreads(api.em);
    } finally {
      this.cleanup?.();
    }
  }
}

/** Expose positive existential witnesses as ordinary model constants. */
async function preserveWitnesses(solver: Solver<"verification">): Promise<boolean> {
  const context = solver.ctx;
  const collect = (expr: Expr<"verification">, constants: Map<number, Expr<"verification">>) => {
    if (context.isConst(expr) && expr.decl().kind() === Z3_decl_kind.Z3_OP_UNINTERPRETED) {
      constants.set(expr.id(), expr);
    } else if (context.isQuantifier(expr)) {
      collect(expr.body(), constants);
    } else if (context.isApp(expr)) {
      for (const child of expr.children()) collect(child, constants);
    }
  };
  const original = new Map<number, Expr<"verification">>();
  const goal = new context.Goal();
  for (const assertion of solver.assertions()) {
    collect(assertion, original);
    goal.add(assertion);
  }
  const normalized = await new context.Tactic("nnf").apply(goal);
  if (normalized.length() !== 1) return false;
  const expression = normalized.getSubgoal(0).asExpr();
  const constants = new Map<number, Expr<"verification">>();
  collect(expression, constants);

  // Z3 may omit tactic-generated Skolem constants from its model.
  // Ordinary fresh constants retain the existential assignments.
  const replacements: [Expr<"verification">, Expr<"verification">][] = [];
  for (const [id, expr] of constants)
    if (!original.has(id)) replacements.push([expr, context.FreshConst(expr.sort, "witness")]);
  if (!replacements.length) return true;
  solver.add(context.substitute(expression, ...replacements) as typeof expression);
  return (await solver.check()) === "sat";
}

function extractModel(model: Model<"verification">, constants?: ReadonlyMap<string, string>) {
  const domains = new Map<string, Expr<"verification">[]>();
  const identities = new Map<string, string>();
  const usedIdentities = new Set<string>();
  const counters = new Map<string, number>();
  const values: Record<string, string> = {};
  const facts: string[] = [];
  const context = model.ctx;
  const remember = (value: Expr<"verification">) => {
    const type = value.sort.toString();
    if (type === "Int") {
      const integer = BigInt(value.toString().replace(/^\(- (\d+)\)$/, "-$1"));
      if (integer < -9223372036854775808n || integer > 9223372036854775807n) return;
    }
    const list = domains.get(type) ?? [];
    if (!list.some((v) => v.toString() === value.toString())) list.push(value);
    domains.set(type, list);
  };
  for (const sort of model.getSorts()) {
    for (const value of model.sortUniverse(sort)) remember(value);
  }
  for (const [name, type] of constants ?? []) {
    const sortName = type.replace(/^\||\|$/g, "");
    const sort =
      sortName === "Int"
        ? context.Int.sort()
        : sortName === "Bool"
          ? context.Bool.sort()
          : sortName === "String"
            ? context.String.sort()
            : context.Sort.declare(sortName);
    remember(model.eval(context.Const(name.replace(/^\||\|$/g, ""), sort), true));
  }
  for (const decl of model.decls()) {
    if (decl.arity() !== 0) continue;
    const val = model.eval(decl.call(), true);
    remember(val);
    const name = String(decl.name());
    if (name.startsWith("id_")) {
      const type = val.sort.toString().replace(/^type_/, "");
      const id = decodeURIComponent(name.slice(4 + type.length));
      usedIdentities.add(type + ":" + id);
      identities.set(val.toString(), type + ":" + JSON.stringify(id));
    }
  }
  const render = (value: Expr<"verification">): string => {
    const type = value.sort.toString();
    const raw = value.toString();
    if (type.startsWith("type_")) {
      const entity = type.slice(5);
      if (!identities.has(raw)) {
        let index = counters.get(entity) ?? 0;
        let identity: string;
        do {
          identity = entity + ":" + entity.toLowerCase()[0] + ++index;
        } while (usedIdentities.has(identity));
        counters.set(entity, index);
        usedIdentities.add(identity);
        identities.set(raw, identity);
      }
      return identities.get(raw)!;
    }
    if (context.isString(value)) return JSON.stringify(value.asString());
    if (type === "Int") return raw.replace(/^\(- (\d+)\)$/, "-$1");
    return raw;
  };
  for (const decl of model.decls()) {
    if (decl.arity() === 0) continue;
    const interpretation = model.get(decl);
    if ("numEntries" in interpretation) {
      for (let i = 0; i < interpretation.numEntries(); i++) {
        const entry = interpretation.entry(i);
        for (let j = 0; j < entry.numArgs(); j++) remember(entry.argValue(j));
      }
    }
    for (let i = 0; i < decl.arity(); i++) {
      const sort = decl.domain(i).toString();
      if (sort === "Int") remember(context.Int.val(0));
      if (sort === "String") remember(context.String.val(""));
    }
  }
  for (const decl of model.decls()) {
    const name = String(decl.name());
    if (decl.arity() === 0) {
      values[name] = render(model.eval(decl.call(), true));
      continue;
    }
    if (!name.startsWith("base_")) continue;
    const choices = Array.from({ length: decl.arity() }, (_, i) => {
      const type = decl.domain(i).toString();
      if (type === "Bool") return [context.Bool.val(false), context.Bool.val(true)];
      return domains.get(type) ?? [];
    });
    const enumerate = (args: Expr<"verification">[]) => {
      if (args.length === choices.length) {
        if (context.isTrue(model.eval(decl.call(...args), true)))
          facts.push(name.slice(5).replace(/_\d+$/, "") + "(" + args.map(render).join(", ") + ");");
        return;
      }
      for (const choice of choices[args.length]) enumerate([...args, choice]);
    };
    enumerate([]);
  }
  return { values, facts };
}

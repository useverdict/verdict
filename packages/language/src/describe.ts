import type { ProgramNode, TermNode, PredicateNode, BodyNode, FactDeclarationType } from "./ast.js";
import type { ProgramValidationOptions } from "./validation-directives.js";
import { resolveValidationOptions } from "./validation-directives.js";
import { lowerProgramAttributes } from "./attribute-lowering.js";
import { inlineScalarConstants, scalarScope } from "./scalars.js";
import { describeInvariants } from "./invariants.js";
import type { DataInvariantDescription } from "./invariants.js";
import { validateProgramDeclarations } from "./validate.js";

/** Project logical signatures and source metadata after host validation. */
export type ProgramDescription = {
  dataInvariants: DataInvariantDescription[];
  protocolVersion: number;
  dialect: "sqlite" | "postgres";
  profile: "authorization" | "general";
  tables: {
    tableName: string;
    predicate: string;
    columns: { name: string; sqlType: string }[];
    primaryKey?: string;
  }[];
  contextPredicates: { predicate: string; argumentTypes: string[] }[];
  globals: { name: string; type: string }[];
  predicates: string[];
  entityTypes: string[];
  actions: string[];
  predicateSignatures: { predicate: string; arity: number; signatures: string[][] }[];
  authorizations: {
    actorType: string;
    resourceType: string;
    actions: string[];
    openAction: boolean;
  }[];
};

export function describeProgram(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
): ProgramDescription {
  const errors = validateProgramDeclarations(program, { hostMode: "", ...options });
  if (errors.length) throw new Error(errors.map((e) => e.message).join(", "));
  const profile = resolveValidationOptions(program, { ...options, mode: "program" }).profile;
  const logical = options.hostMode === "managed" || options.hostMode === "test";
  const predicates = new Set<string>(),
    entityTypes = new Set<string>(),
    actions = new Set<string>();
  const tables = [],
    contextPredicates = [];
  const signatures = new Map<string, Map<string, string[]>>();
  const definitions = scalarScope(program);
  const globals = program.scalarDefinitions.flatMap((d) => {
    const type = d.kind === "declare" ? d.type : termType(d.value);
    if (/^[A-Z]/.test(type)) entityTypes.add(type);
    return d.kind === "declare" ? [{ name: d.name, type }] : [];
  });
  const source = lowerProgramAttributes(inlineScalarConstants(program, definitions));
  function add(name: string, types: string[]) {
    predicates.add(name);
    const key = name + "/" + types.length;
    const entries = signatures.get(key) ?? new Map<string, string[]>();
    entries.set(JSON.stringify(types), types);
    signatures.set(key, entries);
    for (const type of types) if (/^[A-Z]/.test(type)) entityTypes.add(type);
  }
  for (const d of source.factDeclarations) {
    const types = d.types.map(declarationType);
    add(d.name, types);
    if (!logical && !d.annotations?.length) {
      tables.push({
        tableName: d.name,
        predicate: d.name,
        columns: types.map((type, i) => ({
          name: "c" + i,
          sqlType:
            type === "int" ? "bigint" : ["boolean", "timestamptz"].includes(type) ? type : "text",
        })),
      });
    }
    for (const a of d.annotations ?? []) {
      if (a.kind === "context") contextPredicates.push({ predicate: d.name, argumentTypes: types });
      else if (!logical)
        tables.push({
          tableName: a.table,
          predicate: d.name,
          columns: a.columns.map((c) => ({ name: c.column, sqlType: c.physicalType })),
          primaryKey: a.primaryKey,
        });
    }
  }
  const rules = source.clauses.map(({ head, body }) => ({ head, atoms: atoms(body) }));
  for (const { head, atoms } of rules) {
    predicates.add(head.name);
    for (const item of [head, ...atoms])
      for (const arg of item.args) {
        const type = termType(arg);
        if (/^[A-Z]/.test(type)) entityTypes.add(type);
      }
    if (!atoms.length)
      add(
        head.name,
        head.args.map((t) => termType(t)),
      );
    if (
      profile === "authorization" &&
      ["allow", "deny"].includes(head.name) &&
      head.args[1]?.kind === "string"
    )
      actions.add(head.args[1].value);
  }
  for (let pass = 0; pass < rules.length; pass++) {
    for (const { head, atoms } of rules) {
      if (!atoms.length) continue;
      const vars = new Map<string, string>();
      let compatible = true;
      for (const atom of atoms) {
        const key = atom.name + "/" + atom.args.length;
        if (!signatures.has(key) && options.synthesizeUndeclaredFacts && !predicates.has(atom.name))
          add(
            atom.name,
            atom.args.map(() => "any"),
          );
        const variants = [...(signatures.get(key)?.values() ?? [])];
        const types = variants.find((types) =>
          atom.args.every(
            (arg, i) => termType(arg) === "any" || types[i] === "any" || types[i] === termType(arg),
          ),
        );
        if (variants.length && !types) compatible = false;
        atom.args.forEach((arg, i) => {
          if (arg.kind !== "variable" || !types?.[i] || types[i] === "any") return;
          const previous = vars.get(arg.name);
          if (previous && previous !== types[i]) compatible = false;
          vars.set(arg.name, types[i]);
        });
      }
      if (!compatible) {
        if (!signatures.has(head.name + "/" + head.args.length))
          signatures.set(head.name + "/" + head.args.length, new Map());
        continue;
      }
      add(
        head.name,
        head.args.map((t) =>
          t.kind === "runtime"
            ? (globals.find((g) => g.name === t.name)?.type ?? "any")
            : t.kind === "variable"
              ? (vars.get(t.name) ?? "any")
              : termType(t),
        ),
      );
    }
  }
  const authorizations = new Map<
    string,
    { actorType: string; resourceType: string; actions: string[]; openAction: boolean }
  >();
  if (profile === "authorization") {
    predicates.add("authorize");
    const allow = signatures.get("allow/3") ?? new Map<string, string[]>();
    signatures.set("authorize/3", allow);
    for (const types of allow.values()) {
      const actorType = types[0],
        resourceType = types[2];
      const key = actorType + "/" + resourceType;
      const group = authorizations.get(key) ?? {
        actorType,
        resourceType,
        actions: [],
        openAction: false,
      };
      for (const { head } of rules)
        if (head.name === "allow" && head.args.length === 3) {
          const action = head.args[1];
          if (action.kind === "string") group.actions.push(action.value);
          else group.openAction = true;
        }
      group.actions = [...new Set(group.actions)].sort();
      authorizations.set(key, group);
    }
  }
  const predicateSignatures = [];
  for (const predicate of [...predicates].sort())
    for (let arity = 1; arity <= 3; arity++) {
      const entries = signatures.get(predicate + "/" + arity);
      if (entries)
        predicateSignatures.push({ predicate, arity, signatures: sorted([...entries.values()]) });
    }
  return {
    dataInvariants: describeInvariants(program),
    protocolVersion: 1,
    dialect: program.database ?? options.dialect ?? "sqlite",
    profile,
    tables: sorted(tables),
    contextPredicates: sorted(contextPredicates),
    globals: sorted(globals),
    predicates: [...predicates].sort(),
    entityTypes: [...entityTypes].sort(),
    actions: [...actions].sort(),
    predicateSignatures,
    authorizations: sorted([...authorizations.values()]),
  };
}

function sorted<T>(items: T[]): T[] {
  return items.sort((a, b) =>
    JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0,
  );
}

function declarationType(d: FactDeclarationType): string {
  return d.kind === "identity" ? d.name : d.kind === "literal" ? termType(d.term) : d.kind;
}
function termType(t: TermNode): string {
  switch (t.kind) {
    case "identity":
      return t.typeName;
    case "integer":
      return "int";
    case "string":
    case "boolean":
      return t.kind;
    case "qualified-variable":
      return t.qualifier;
    default:
      return "any";
  }
}
function atoms(body?: BodyNode): PredicateNode[] {
  if (!body || body.kind === "comparison") return [];
  if (body.kind === "predicate") return [body];
  if (body.kind === "not") return atoms(body.operand);
  return body.operands.flatMap(atoms);
}

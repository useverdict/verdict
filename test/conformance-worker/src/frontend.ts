import { createInterface } from "node:readline";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import type { ProgramValidationOptions } from "@useverdict/language";
import * as language from "@useverdict/language";
import type { ProgramNode } from "@useverdict/language";

type FrontendOptions = ProgramValidationOptions & { dialect?: "postgres" | "sqlite" };
const frontend = language as typeof language & {
  describeProgram?: (program: ProgramNode, options: FrontendOptions) => unknown;
};

const syntaxOnly = process.argv.includes("--syntax-only-worker");
const require = createRequire(import.meta.url);
const fromFormatter = createRequire(require.resolve("@useverdict/fmt"));
const { Parser, Language } = fromFormatter("web-tree-sitter");
await Parser.init();
const parser = new Parser();
parser.setLanguage(
  await Language.load(readFileSync(fromFormatter.resolve("@useverdict/tree-sitter/wasm"))),
);
for await (const line of createInterface({ input: process.stdin })) {
  const {
    id,
    op,
    policyVd,
    ...options
  }: FrontendOptions & { id: string; op: string; policyVd: string } = JSON.parse(line);
  let result;
  try {
    if (op !== "frontend") throw new Error("Expected frontend request");
    if (syntaxOnly) {
      const tree = parser.parse(policyVd);
      result = { accepted: !tree.rootNode.hasError };
      tree.delete();
    } else {
      const parsed = frontend.describeProgram
        ? (Reflect.apply(language.parseProgram, undefined, [
            policyVd,
            { skipVerification: true, programSyntax: true },
          ]) as ReturnType<typeof language.parseProgram>)
        : language.parseProgram(policyVd);
      if (!parsed.ok) throw parsed.error;
      const describe = frontend.describeProgram
        ? frontend.describeProgram(parsed.program, options)
        : describeCompiled(parsed.program, options);
      result = { accepted: true, describe };
    }
  } catch (error) {
    result = { accepted: false, errorMessage: String(error) };
  }
  console.log(JSON.stringify({ id, ok: true, ...result }));
}

/** Project the metadata exposed by the installed compiler without synthesizing missing signatures. */
function describeCompiled(program: ProgramNode, options: FrontendOptions) {
  const compiled = language.compileProgram(program, options);
  const predicates = new Set(compiled.clauses.map((rule) => rule.head.name));
  for (const declaration of compiled.factDeclarations) predicates.add(declaration.name);
  if (compiled.profile === "authorization") predicates.add("authorize");
  const entities = new Set<string>();
  const actions = new Set<string>();
  const signatures = new Map<
    string,
    { predicate: string; arity: number; signatures: string[][] }
  >();
  function add(predicate: string, types: string[]) {
    const key = predicate + "/" + types.length;
    const group = signatures.get(key) ?? { predicate, arity: types.length, signatures: [] };
    if (!group.signatures.some((item) => JSON.stringify(item) === JSON.stringify(types)))
      group.signatures.push(types);
    signatures.set(key, group);
    for (const type of types) if (/^[A-Z]/.test(type)) entities.add(type);
  }
  for (const decl of compiled.factDeclarations)
    add(
      decl.name,
      decl.types.map((type) => {
        if (type.kind === "identity") return type.type;
        if (type.kind === "constant") return type.valueType === "number" ? "int" : type.valueType;
        return "any";
      }),
    );
  for (const { head } of compiled.clauses) {
    add(
      head.name,
      head.terms.map((term) => {
        if (term.kind === "identity") return term.type;
        if (term.kind === "constant")
          return typeof term.value === "number" || typeof term.value === "bigint"
            ? "int"
            : typeof term.value;
        return term.qualifier ?? "any";
      }),
    );
    const action = head.terms[1];
    if (
      compiled.profile === "authorization" &&
      ["allow", "deny"].includes(head.name) &&
      action?.kind === "constant" &&
      typeof action.value === "string"
    )
      actions.add(action.value);
  }
  const globals = program.scalarDefinitions.flatMap((d) =>
    d.kind === "declare" ? [{ name: d.name, type: d.type }] : [],
  );
  for (const global of globals) if (/^[A-Z]/.test(global.type)) entities.add(global.type);
  return {
    protocolVersion: 1,
    dialect: compiled.database ?? options.dialect,
    profile: compiled.profile,
    predicates: [...predicates].sort(),
    entityTypes: [...entities].sort(),
    actions: [...actions].sort(),
    globals,
    predicateSignatures: [...signatures.values()].sort(
      (a, b) => a.predicate.localeCompare(b.predicate) || a.arity - b.arity,
    ),
    tables: compiled.sources.map((source) => ({
      tableName: source.table,
      predicate: source.predicate,
      columns: source.terms.map((t) => ({ name: t.column, sqlType: t.physicalType })),
      primaryKey: source.primaryKey,
    })),
    contextPredicates: compiled.contextDeclarations.map((d) => ({
      predicate: d.predicate,
      argumentTypes: d.terms.map((t) =>
        t.kind === "identity"
          ? t.type
          : t.kind === "constant"
            ? t.valueType === "number"
              ? "int"
              : t.valueType
            : t.kind,
      ),
    })),
    authorizations: [],
    dataInvariants: [],
  };
}

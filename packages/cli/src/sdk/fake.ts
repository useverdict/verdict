import type { Model, Resource } from "./model.js";
import { outerColumn, physicalType } from "./model.js";
import { generatedHeader, method, param, querySignature, signature, typeSystem } from "./go.js";
import type { GoTypes } from "./go.js";
import { goString } from "./policy.js";

export function emitFake(model: Model, name: string, path: string) {
  const go = typeSystem(model, "authz.");
  const lines = [
    generatedHeader,
    "// Verdict SDK fake package.",
    `package ${name}`,
    "import (",
    '"context"',
    '"fmt"',
    '"useverdict.dev/go/verdict/aot"',
    `authz ${goString(path)}`,
  ];
  const types = model.resources
    .flatMap(({ type, actors }) => [type, ...actors])
    .concat(
      model.queries.flatMap(({ inputs, outputs }) =>
        [...inputs, ...outputs].map(({ type }) => type),
      ),
    );
  if (types.some((type) => go.type(type) === "uuid.UUID")) lines.push('"github.com/google/uuid"');
  if (types.some((type) => go.type(type) === "pgtype.UUID"))
    lines.push('"github.com/jackc/pgx/v5/pgtype"');
  lines.push(")", "var _ authz.Client = (*Fake)(nil)", "var _ = fmt.Sprint");
  if (model.bindings.length) lines.push("var _ authz.Root = (*Fake)(nil)");
  lines.push(`type Fake struct {
    all bool
    Bindings authz.Bindings
    Transactions []authz.Tx
    OnVerifyTables func(context.Context) error`);
  for (const resource of model.resources) {
    lines.push(`grants${resource.name} []grant${resource.name}`);
    for (const op of resource.operations) {
      const info = signature(resource, op, go, "authz.");
      lines.push(
        `On${resource.name}${info.name} func${fakeSignature(info.signature.slice(info.name.length))}`,
      );
    }
  }
  for (const query of model.queries)
    lines.push(
      `On${query.name} func${querySignature(query, go, "authz.").slice(query.name.length)}`,
    );
  lines.push(
    "}",
    "type Grant func(*Fake)",
    "func New(grants ...Grant) *Fake { f := &Fake{}; for _, grant := range grants { grant(f) }; return f }",
    "func AllowAll(grants ...Grant) *Fake { f := New(grants...); f.all = true; return f }",
    "func DenyAll(grants ...Grant) *Fake { return New(grants...) }",
    "func (f *Fake) Bind(bindings authz.Bindings) authz.Client { f.Bindings = bindings; return f }",
    "func (f *Fake) WithTx(tx authz.Tx) authz.Client { f.Transactions = append(f.Transactions, tx); return f }",
    "func (f *Fake) VerifyTables(ctx context.Context) error { if f.OnVerifyTables != nil { return f.OnVerifyTables(ctx) }; return nil }",
  );
  for (const resource of model.resources) lines.push(emitResourceFake(resource, model, go));
  for (const query of model.queries) {
    const sig = querySignature(query, go, "authz.");
    const args = ["ctx", ...query.inputs.map(({ name }) => param(name)), "opts..."].join(",");
    lines.push(`func (f *Fake) ${sig} {
      if f.On${query.name} != nil { return f.On${query.name}(${args}) }
      return ${query.result === "check" ? "false" : "nil"}, fmt.Errorf("set On${query.name} to provide a fake result")
    }`);
  }
  return lines.join("\n");
}

function fakeSignature(source: string) {
  return source.replaceAll(/(?<!\.)\bSQLFragment\b/g, "authz.SQLFragment");
}

function emitResourceFake(resource: Resource, model: Model, go: GoTypes) {
  const { name, actors, type } = resource;
  const id = go.type(type);
  const actor = actors.length === 1 ? go.type(actors[0]) : `authz.${name}Actor`;
  const action = `authz.${name}Action`;
  const actorArg = `actor ${actor}, action ${action}`;
  const grant = `grant${name}`;
  const receiver = `fake${name}`;
  const identity = type.kind === "identity" ? type.type : type.key;
  const typeName = physicalType(type, model.sources);
  const marker = outerColumn.split(".").map(goString).join(".");
  const lines = [
    `type ${grant} struct { actor ${actor}; action ${action}; id ${id}; allow bool }`,
    `type ${receiver} struct { *Fake }`,
    `var _ authz.${name}Client = ${receiver}{}`,
    `func (f *Fake) ${name}() authz.${name}Client { return ${receiver}{f} }`,
    `func Allow${name}(${actorArg}, id ${id}) Grant {
      return func(f *Fake) { f.grants${name} = append(f.grants${name}, ${grant}{actor,action,id,true}) }
    }`,
    `func Deny${name}(${actorArg}, id ${id}) Grant {
      return func(f *Fake) { f.grants${name} = append(f.grants${name}, ${grant}{actor,action,id,false}) }
    }`,
    `func (f ${receiver}) decision(${actorArg}, id ${id}) bool {
      for i := len(f.grants${name})-1; i >= 0; i-- {
        grant := f.grants${name}[i]
        if grant.actor == actor && grant.action == action && grant.id == id { return grant.allow }
      }
      return f.all
    }`,
    `func (f ${receiver}) list(${actorArg}, allow bool) []${id} {
      result := make([]${id},0)
      seen := make(map[${id}]bool)
      for _, grant := range f.grants${name} {
        if grant.actor != actor || grant.action != action || seen[grant.id] { continue }
        seen[grant.id] = true
        if f.decision(actor,action,grant.id) == allow { result = append(result,grant.id) }
      }
      return result
    }`,
  ];

  for (const op of resource.operations) {
    const info = signature(resource, op, go, "authz.");
    const hook = `f.On${name}${info.name}`;
    const extra = method(op, id)
      .extra.split(", ")
      .filter(Boolean)
      .map((arg) => arg.split(" ")[0]);
    const args = [
      ...(op.startsWith("sql.") ? [] : ["ctx"]),
      "actor",
      "action",
      ...extra,
      "opts...",
    ].join(",");
    lines.push(`func (f ${receiver}) ${fakeSignature(info.signature)} {
      if ${hook} != nil { return ${hook}(${args}) }`);
    switch (op) {
      case "can":
        lines.push("return f.decision(actor, action, id), nil");
        break;
      case "enforce": {
        const klass = actors[0].kind === "identity" ? actors[0].type : "";
        lines.push(`if f.decision(actor,action,id) { return nil }
          ${
            actors.length === 1
              ? `kind, actorID := ${goString(klass)}, fmt.Sprint(actor)`
              : "kind, actorID, err := actor.Identity(); if err != nil { return err }"
          }
          return aot.Denied(kind,actorID,string(action),${goString(identity)},fmt.Sprint(id))`);
        break;
      }
      case "enumerate":
        lines.push(`return f.list(actor,action,true), false, nil`);
        break;
      case "filter":
        lines.push(`result := make([]${id},0,len(ids))
          for _, id := range ids { if f.decision(actor,action,id) { result = append(result,id) } }
          return result,nil`);
        break;
      case "sql.exists":
        lines.push(`ids := f.list(actor,action,!f.all)
          sql := ${goString(marker + " = ANY($1::text::" + typeName + "[])")}
          if f.all { sql = "NOT ("+sql+")" }
          args := make([]string,len(ids))
          for i, id := range ids { args[i] = fmt.Sprint(id) }
          return aot.Fragment(aot.Template{SQL:sql, ParameterOrigins:[]string{"grants"}},[]any{aot.EncodeArray(args)},startParam,${goString(typeName)},${goString(marker)},col)`);
        break;
      case "sql.enumerate":
        lines.push(`ids := f.list(actor,action,true)
          args := make([]string,len(ids))
          for i, id := range ids { args[i] = fmt.Sprint(id) }
          return aot.Fragment(aot.Template{SQL:${goString("SELECT value FROM unnest($1::text::" + typeName + "[]) AS grants(value)")}, ParameterOrigins:[]string{"grants"}},[]any{aot.EncodeArray(args)},startParam,${goString(typeName)},"","")`);
        break;
    }
    lines.push("}");
  }
  return lines.join("\n");
}

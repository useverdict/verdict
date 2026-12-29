import type { Fact, GroundTerm } from "@useverdict/engine";
import type { PostgresFactSource } from "../backend/config.js";
import type { PostgresBoundSession } from "../adapters/types.js";
import { identifier } from "../backend/config.js";
import { encodeTermValue } from "../backend/transport.js";

/** Creates explicit typed fixture tables from ground inputs, without policy type inference. */
export async function createParitySources(
  executor: PostgresBoundSession,
  facts: readonly { readonly name: string; readonly terms: readonly GroundTerm[] }[],
): Promise<PostgresFactSource[]> {
  const sources: PostgresFactSource[] = [];
  const shapes = new Map<string, PostgresFactSource>();
  for (const fact of facts) {
    const types = fact.terms.map(groundType);
    const signature = JSON.stringify([fact.name, types]);
    let source = shapes.get(signature);
    if (!source) {
      source = {
        predicate: fact.name,
        schema: "pg_temp",
        table: `parity_${sources.length}`,
        terms: types.map((type, i) => ({
          column: `arg${i}`,
          type,
          physicalType:
            type.kind === "constant" && type.valueType === "number"
              ? "bigint"
              : type.kind === "constant" && type.valueType === "boolean"
                ? "boolean"
                : "text",
        })),
      };
      // COLLATE applies only to text; every managed tuple has a concrete unique key.
      const definitions = source.terms.map(
        (t) =>
          `${identifier(t.column)} ${t.physicalType}${t.physicalType === "text" ? ' COLLATE "C"' : ""} NOT NULL`,
      );
      await executor.query(
        `CREATE TEMP TABLE ${identifier(source.table)} (${definitions.length ? `${definitions.join(",")}, PRIMARY KEY (${source.terms.map((t) => identifier(t.column)).join(",")})` : "unit boolean PRIMARY KEY DEFAULT TRUE CHECK(unit)"})`,
        [],
      );
      shapes.set(signature, source);
      sources.push(source);
    }
    await executor.query(
      `INSERT INTO ${identifier(source.table)} ${source.terms.length ? `VALUES (${source.terms.map((_, i) => `$${i + 1}`).join(",")})` : "DEFAULT VALUES"} ON CONFLICT DO NOTHING`,
      fact.terms.map(encodeTermValue),
    );
  }
  return sources;
}
/** Logical tags derive from fixture terms, independent of PostgreSQL row encoding. */
function groundType(term: GroundTerm): PostgresFactSource["terms"][number]["type"] {
  return term.kind === "identity"
    ? { kind: "identity", type: term.type }
    : {
        kind: "constant",
        valueType:
          typeof term.value === "bigint"
            ? "number"
            : (typeof term.value as "number" | "string" | "boolean"),
      };
}

/** Adapts compiler-only zero-arity stored fixtures to the public store's one-term contract. */
export function adaptPublicFactArity<T>(fixture: T): T {
  const value = structuredClone(fixture) as T;
  const names = new Set(
    (value as { facts: Fact[] }).facts.filter((f) => !f.terms.length).map((f) => f.name),
  );
  function visit(node: unknown): void {
    if (!node || typeof node !== "object") return;
    const object = node as Record<string, unknown>;
    if (
      typeof object.name === "string" &&
      names.has(object.name) &&
      Array.isArray(object.terms) &&
      object.terms.length === 0
    )
      object.terms = [{ kind: "constant", value: true }];
    Object.values(object).forEach(visit);
  }
  visit(value);
  return value;
}

import { describe, expect, it } from "vitest";
import { replacePlaceholders, validatePlaceholder } from "./placeholders.js";

describe("validatePlaceholder", () => {
  it("accepts positional, named, PgTyped, and sqlc placeholders with optional casts", () => {
    for (const token of [
      "$1::uuid",
      ":actor::text",
      ":actor!",
      ":actor?",
      ":actor!::uuid",
      ":actor?::text",
      ":ids!::uuid[]",
      "@actor::bigint",
      "sqlc.arg(actor)::integer",
      "sqlc.narg(active)::boolean",
      "$65535::uuid[]",
      ":actor::TEXT[]",
      "@label::varchar",
    ]) {
      expect(() => validatePlaceholder(token), `expected ${token} to be valid`).not.toThrow();
    }
  });

  it("rejects malformed placeholders and trailing SQL fragments", () => {
    for (const token of [
      "$0::uuid",
      "$65536::uuid",
      "actor::uuid",
      "sqlc.arg(actor, org)::uuid",
      "@actor::",
      "@actor!",
      ":actor!!",
      "$1::uuid::text",
      "$1::uuid[];",
      "$1::uuid--",
      "$1::uuid[1]",
      "$1 ::uuid",
      "$1::uuid ",
      "$1::uuid + 1",
      "$1::uuid/* comment */",
    ]) {
      expect(() => validatePlaceholder(token), `expected ${token} to be rejected`).toThrow();
    }
  });
});

describe("replacePlaceholders", () => {
  it("preserves explicit casts and skips quoted literals and comments", () => {
    const sql =
      "SELECT $1::uuid, $2::uuid[], $3::integer, $4, $5::uuid, $1::text, $1, '$1::uuid' /* $2::uuid[] */";
    const wantSql =
      "SELECT $1::uuid, sqlc.arg(ids)::UUID[], @number::int4, $2, $3::uuid, $1::uuid::text, $1::uuid, '$1::uuid' /* $2::uuid[] */";
    const origins = ["actor", "ids", "number", "bound", "second"];
    const mapping = {
      actor: "$1::uuid",
      ids: "sqlc.arg(ids)::UUID[]",
      number: "@number::int4",
    };
    const result = replacePlaceholders(sql, origins, 1, mapping);
    expect(result.sql).toBe(wantSql);
    expect(result.tokens).toEqual([
      "$1::uuid",
      "sqlc.arg(ids)::UUID[]",
      "@number::int4",
      "$2",
      "$3",
    ]);
    expect(result.next).toBe(4);
  });

  it("supports PgTyped :name! and :name? placeholders", () => {
    const result = replacePlaceholders("SELECT $1::uuid, $2::text", ["actor", "org"], 1, {
      actor: ":actor!::uuid",
      org: ":org?",
    });
    expect(result.sql).toBe("SELECT :actor!::uuid, :org?::text");
    expect(result.tokens).toEqual([":actor!::uuid", ":org?"]);
  });
});

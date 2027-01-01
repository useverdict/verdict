import type pg from "pg";
import type { SQLInputValue } from "node:sqlite";
import type { Telemetry } from "@useverdict/conformance";

export class Statements {
  private queries: { sql: string; params: unknown[] }[] = [];

  record(sql: string, params: readonly unknown[]) {
    this.queries.push({ sql, params: [...params] });
  }

  reset() {
    this.queries = [];
  }

  private take() {
    const queries = this.queries;
    this.queries = [];
    const telemetry: Telemetry & { explain: unknown[] } = {
      sql: queries.map((q) => q.sql),
      paramCount: queries.reduce((n, q) => n + q.params.length, 0),
      explain: [],
    };
    return { queries, telemetry };
  }

  sqlite(query: (sql: string, ...params: SQLInputValue[]) => unknown[]) {
    const { queries, telemetry } = this.take();
    for (const { sql, params } of queries) {
      telemetry.explain.push(...query(`EXPLAIN QUERY PLAN ${sql}`, ...(params as SQLInputValue[])));
    }
    return telemetry;
  }

  async postgres(conn: pg.Client) {
    const { queries, telemetry } = this.take();
    if (!queries.length) return telemetry;
    await conn.query("BEGIN");
    try {
      await conn.query("SET LOCAL enable_seqscan = off");
      for (const { sql, params } of queries) {
        const result = await conn.query(
          `EXPLAIN (ANALYZE, FORMAT JSON, COSTS OFF, TIMING OFF) ${sql}`,
          params,
        );
        telemetry.explain.push(...result.rows[0]["QUERY PLAN"]);
      }
    } finally {
      await conn.query("ROLLBACK");
    }
    return telemetry;
  }

  observe(conn: pg.Client): pg.Client {
    return new Proxy(conn, {
      get: (target, key) => {
        if (key === "query")
          return (input: string | pg.QueryConfig, params: unknown[] = []) => {
            const sql = typeof input === "string" ? input : input.text;
            if (/^\s*(SELECT|WITH|VALUES)\b/i.test(sql))
              this.record(sql, typeof input === "string" ? params : (input.values ?? []));
            return typeof input === "string" ? target.query(input, params) : target.query(input);
          };
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  }
}

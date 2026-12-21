import { fileURLToPath } from "node:url";
import { format } from "sql-formatter";
import { stringifyValues } from "@useverdict/values";
import type { CapturedStatement } from "./run.js";
import type { Target } from "./suites.js";

export type Statement = { readonly sql: string; readonly parameters: readonly unknown[] };

/** Compare exact SQL text and ordered, typed parameters, ignoring display metadata. */
export function equalStatements(left: readonly Statement[], right: readonly Statement[]): boolean {
  const serialize = (statements: readonly Statement[]) =>
    stringifyValues(statements.map(({ sql, parameters }) => [sql, parameters]));
  return serialize(left) === serialize(right);
}

/** Format inspection SQL for its target dialect while preserving bind markers. */
function formatStatements(target: Target, statements: readonly Statement[]) {
  let complete = true;
  const formatted = statements.map(({ sql, parameters }) => {
    // PostgreSQL interprets newlines between adjacent string literals as concatenation.
    // The formatter can erase that distinction. Fall back conservatively for adjacent quotes.
    if (target === "embedded-postgres" && /'(?:\s|--[^\r\n]*|\/\*[\s\S]*?\*\/)+'/.test(sql)) {
      complete = false;
      return { sql, parameters };
    }
    try {
      return {
        sql:
          format(sql, { language: target === "embedded-postgres" ? "postgresql" : "sqlite" }) +
          "\n",
        parameters,
      };
    } catch {
      complete = false;
      return { sql, parameters };
    }
  });
  return { statements: formatted, complete };
}

/** Resolve the snapshot file for a target and case. */
export function sqlSnapshotPath({
  target,
  suite,
  case: caseId,
}: {
  target: Target;
  suite: string;
  case: string;
}): string {
  return fileURLToPath(
    new URL(`./suites/${encodeURIComponent(suite)}/sql/${target}/${caseId}.sql`, import.meta.url),
  );
}

/** Render statements in execution order with typed bindings and their origins as SQL comments. */
export function formatSqlForSnapshot(
  target: Target,
  statements: readonly CapturedStatement[],
): string {
  const formatted = formatStatements(target, statements);
  const sql = (formatted.complete ? formatted.statements : statements).map(
    ({ sql, parameters }, index) => {
      const origins = statements[index].parameterOrigins;
      return [
        sql.trimEnd(),
        `-- Parameters: ${stringifyValues(parameters)}`,
        ...(origins?.length ? [`-- Parameter origins: ${stringifyValues(origins)}`] : []),
      ].join("\n");
    },
  );
  return sql.length ? sql.join("\n\n") + "\n" : "-- No statements\n";
}

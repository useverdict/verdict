import type { ParameterReference } from "@useverdict/engine/internal";

/**
 * Keep only CTEs reachable from the correlated fragment and compact their binds.
 * The renderer emits unique unquoted names and standard quoted SQL tokens.
 */
export function finalizeExists(
  root: string,
  ctes: readonly string[],
  recursiveCtes: ReadonlySet<string>,
  parameters: readonly ParameterReference<"text" | "uuid">[],
  preserveParameters = false,
): { sql: string; parameters: readonly ParameterReference<"text" | "uuid">[] } {
  const tokens =
    /'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\$\d+|[a-z_][a-z_0-9$]*/gi;
  const definitions = new Map<string, string>();
  for (const cte of ctes) {
    const name = /^([a-z_]\w*|"verdict_outer_column") AS \(/.exec(cte)?.[1];
    if (name) definitions.set(name, cte);
  }
  const used = new Set<string>();
  const binds = new Set<number>();
  const pending = [root];
  for (const sql of pending) {
    for (const match of sql.matchAll(tokens)) {
      const token = match[0];
      if (!preserveParameters && token.startsWith("$")) binds.add(Number(token.slice(1)));
      const definition = definitions.get(token);
      if (definition && !used.has(token)) {
        used.add(token);
        pending.push(definition);
      }
    }
  }
  const live = [...definitions].flatMap(([name, cte]) => (used.has(name) ? [cte] : []));
  const recursive = [...used].some((name) => recursiveCtes.has(name));
  const prefix = live.length ? `WITH${recursive ? " RECURSIVE" : ""} ${live.join(", ")} ` : "";
  if (preserveParameters) {
    return {
      sql: "EXISTS (" + prefix + root + ")",
      parameters,
    };
  }
  const indexes = [...binds].sort((a, b) => a - b);
  const positions = new Map(indexes.map((index, i) => [index, i + 1]));
  return {
    sql:
      "EXISTS (" +
      (prefix + root).replace(tokens, (token) =>
        token.startsWith("$") ? "$" + positions.get(Number(token.slice(1))) : token,
      ) +
      ")",
    parameters: indexes.map((index) => parameters[index - 1]),
  };
}

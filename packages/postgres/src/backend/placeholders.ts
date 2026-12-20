import { scanSqlTokens } from "./sqllex.js";

const NAMED_PLACEHOLDER =
  /^(?:@[A-Za-z_][A-Za-z0-9_]*|:[A-Za-z_][A-Za-z0-9_]*[!?]?|sqlc\.(?:arg|narg)\([A-Za-z_][A-Za-z0-9_]*\))$/;
const POSITIONAL_PLACEHOLDER = /^\$[1-9][0-9]{0,4}$/;
const PLACEHOLDER_CAST = /^[A-Za-z_][A-Za-z0-9_]*(?:\[\])?/;

/**
 * Validates positional (`$N`), named (`@name`, `:name`, PgTyped `:name!`/`:name?`),
 * and sqlc (`sqlc.arg(name)`, `sqlc.narg(name)`) placeholders with an optional PostgreSQL cast.
 */
export function validatePlaceholder(token: string): void {
  const castIndex = token.indexOf("::");
  const explicit = castIndex >= 0;
  const bind = explicit ? token.slice(0, castIndex) : token;
  const cast = explicit ? token.slice(castIndex + 2) : "";
  const castMatch = explicit ? PLACEHOLDER_CAST.exec(cast)?.[0] : undefined;
  if (
    token.length <= 80 &&
    (NAMED_PLACEHOLDER.test(bind) || placeholderPosition(bind) !== 0) &&
    (!explicit || (cast !== "" && castMatch === cast))
  ) {
    return;
  }
  throw new Error(
    `invalid SQL placeholder ${JSON.stringify(token)}: expected $N, @name, :name, :name!, :name?, sqlc.arg(name), or sqlc.narg(name), optionally followed by ::type`,
  );
}

/**
 * Substitutes compiler-owned positional binds without modifying quoted SQL or comments.
 * Unspecified positional binds skip indices explicitly reserved by the caller.
 */
export function replacePlaceholders(
  sql: string,
  origins: readonly string[],
  start: number,
  mapping: Readonly<Record<string, string>> = {},
  fallback?: (origin: string) => string,
): { readonly sql: string; readonly tokens: readonly string[]; readonly next: number } {
  for (const token of Object.values(mapping)) validatePlaceholder(token);
  const tokens: string[] = Array.from({ length: origins.length }, () => "");
  const reserved = new Set<number>();
  let next = start;

  for (let i = 0; i < origins.length; i++) {
    const origin = origins[i];
    let token = mapping[origin] ?? "";
    if (!token && fallback) token = fallback(origin);
    if (!token) continue;
    try {
      validatePlaceholder(token);
    } catch (error) {
      throw new Error(`${origin}: ${error instanceof Error ? error.message : String(error)}`);
    }
    tokens[i] = token;
    const castIndex = token.indexOf("::");
    const bind = castIndex >= 0 ? token.slice(0, castIndex) : token;
    const pos = placeholderPosition(bind);
    if (pos !== 0) {
      reserved.add(pos);
      next = Math.max(next, pos + 1);
    }
  }

  let free = start;
  for (let i = 0; i < tokens.length; i++) {
    if (!tokens[i]) {
      while (reserved.has(free)) free++;
      if (free > 65535) throw new Error("SQL bind index exceeds 65535");
      tokens[i] = `$${free}`;
      free++;
      next = Math.max(next, free);
    }
  }

  const parts: string[] = [];
  let last = 0;
  for (const token of scanSqlTokens(sql)) {
    if (token.kind !== "parameter") continue;
    const num = Number(sql.slice(token.start + 1, token.end));
    const index = num - start;
    if (index >= 0 && index < tokens.length) {
      parts.push(sql.slice(last, token.start), tokens[index]);
      last = token.end;
      const castIndex = tokens[index].indexOf("::");
      if (castIndex >= 0 && sql.startsWith("::", last)) {
        const cast = tokens[index].slice(castIndex + 2);
        const generated = PLACEHOLDER_CAST.exec(sql.slice(last + 2))?.[0] ?? "";
        if (generated && canonicalCast(cast) === canonicalCast(generated)) {
          last += 2 + generated.length;
        }
      }
    }
  }
  parts.push(sql.slice(last));
  return { sql: parts.join(""), tokens, next };
}

function canonicalCast(cast: string): string {
  const lower = cast.toLowerCase();
  const isArray = lower.endsWith("[]");
  let name = isArray ? lower.slice(0, -2) : lower;
  switch (name) {
    case "int4":
      name = "integer";
      break;
    case "int8":
      name = "bigint";
      break;
    case "bool":
      name = "boolean";
      break;
  }
  return isArray ? `${name}[]` : name;
}

function placeholderPosition(token: string): number {
  if (!POSITIONAL_PLACEHOLDER.test(token)) return 0;
  const n = Number(token.slice(1));
  return n > 65535 ? 0 : n;
}

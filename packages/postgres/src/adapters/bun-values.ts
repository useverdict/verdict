import { encodeParameters } from "./values.js";

/** Encodes parameters for Bun, which otherwise coerces arrays to comma-joined strings. */
export function encodeBunParameters(values: unknown[]): unknown[] {
  return encodeParameters(values).map((value) =>
    Array.isArray(value) ? arrayLiteral(value) : value,
  );
}

/** Quotes PostgreSQL array elements so delimiters, NULL text, quotes and backslashes remain data. */
export function arrayLiteral(values: unknown[]): string {
  return `{${values
    .map((value) => {
      if (Array.isArray(value)) return arrayLiteral(value);
      if (value === null) return "NULL";
      return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
    })
    .join(",")}}`;
}

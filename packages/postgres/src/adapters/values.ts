import { PostgresBackendError } from "../backend/config.js";

/** Rejects integer values whose exact value was lost in a driver parser. */
export function preserveExactIntegers(value: unknown): unknown {
  if (typeof value === "number" && Number.isInteger(value) && !Number.isSafeInteger(value))
    throw new PostgresBackendError(
      "driver-integer",
      "PostgreSQL integer values must remain exact; use bigint or decimal strings instead of unsafe numbers.",
    );
  if (Array.isArray(value)) value.forEach(preserveExactIntegers);
  else if (value !== null && typeof value === "object")
    Object.values(value).forEach(preserveExactIntegers);
  return value;
}

/** Decodes the text-protocol types produced by Verdict SQL without caller-installed parsers. */
export function decodePostgresText(oid: number, text: string): unknown {
  if (oid === 16) return text === "t";
  if (oid === 20) return text;
  if ([21, 23, 26, 700, 701].includes(oid)) return preserveExactIntegers(Number(text));
  if (oid === 114 || oid === 3802) return preserveExactIntegers(JSON.parse(text));
  return text;
}

/** Encodes bigint parameters as decimal strings without changing string or array values. */
export function encodeParameters(values: unknown[]): unknown[] {
  preserveExactIntegers(values);
  return values.map((value) => (typeof value === "bigint" ? value.toString() : value));
}

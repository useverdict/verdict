export type Integer = number | bigint;
export const MIN_INT64 = -9223372036854775808n;
export const MAX_INT64 = 9223372036854775807n;

export function isIntegerValue(value: unknown): value is Integer {
  return typeof value === "number" || typeof value === "bigint";
}

export function normalizeInteger(value: Integer): Integer {
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      throw new Error(`Invalid number constant: ${value} (NaN, Infinity, -Infinity not allowed)`);
    if (!Number.isInteger(value))
      throw new Error(`Invalid number constant: ${value} (only integers allowed, no floats)`);
    if (!Number.isSafeInteger(value))
      throw new Error(
        `Integer constant out of safe range: ${value}; use bigint for signed int64 values`,
      );
    return value === 0 ? 0 : value;
  }
  if (typeof value !== "bigint") throw new TypeError("Integer must be a number or bigint");
  if (value < MIN_INT64 || value > MAX_INT64)
    throw new RangeError(`Integer outside signed int64 range: ${value}`);
  return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)
    ? Number(value)
    : value;
}

export function parseInt64(text: string): Integer {
  if (!/^-?[0-9]+$/.test(text)) throw new Error(`Invalid int64 decimal: ${text}`);
  return normalizeInteger(BigInt(text));
}

export function toJsonValues(value: unknown): unknown {
  if (typeof value === "bigint") {
    const normalized = normalizeInteger(value);
    return typeof normalized === "number"
      ? normalized
      : { type: "int64", value: normalized.toString() };
  }
  if (Array.isArray(value)) return value.map(toJsonValues);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, toJsonValues(item)]),
    );
  return value;
}

export function fromJsonValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(fromJsonValues);
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (
      object.type === "int64" &&
      Object.hasOwn(object, "value") &&
      Object.keys(object).length === 2
    ) {
      if (typeof object.value !== "string") throw new Error("Int64 value must be a decimal string");
      return parseInt64(object.value);
    }
    return Object.fromEntries(
      Object.entries(object).map(([key, item]) => [key, fromJsonValues(item)]),
    );
  }
  return value;
}

export function stringifyValues(value: unknown): string {
  return JSON.stringify(toJsonValues(value));
}
export function parseValues(text: string): unknown {
  return fromJsonValues(JSON.parse(text));
}

export { validateProtoJsonIntegers } from "./proto-json.js";

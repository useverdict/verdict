export function validateProtoJsonIntegers(value: unknown): void {
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) validateProtoJsonIntegers(item);
    return;
  }
  for (const [key, item] of Object.entries(value)) {
    if (
      (key === "integerValue" || key === "integer_value") &&
      typeof item === "number" &&
      !Number.isSafeInteger(item)
    ) {
      throw new Error("Unsafe numeric int64 value; encode integerValue as a decimal string");
    }
    validateProtoJsonIntegers(item);
  }
}

export const diagnosticSchema = {
  type: "object",
  required: ["position", "message"],
  additionalProperties: false,
  properties: { position: { type: "integer" }, message: { type: "string" } },
};
export const valueSchema = {
  anyOf: [
    { type: "string" },
    { type: "boolean" },
    { type: "integer", minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER },
    {
      type: "object",
      required: ["type", "id"],
      additionalProperties: false,
      properties: { type: { type: "string" }, id: { type: "string" } },
    },
    {
      type: "object",
      required: ["type", "value"],
      additionalProperties: false,
      properties: { type: { const: "int64" }, value: { type: "string", pattern: "^-?[0-9]+$" } },
    },
  ],
};
export const predicateSchema = {
  type: "object",
  required: ["predicate", "terms"],
  additionalProperties: false,
  properties: {
    predicate: { type: "string" },
    terms: { type: "array", items: valueSchema },
  },
};
export const queryResultSchema = {
  oneOf: [
    {
      type: "object",
      required: ["label", "predicate", "rows"],
      additionalProperties: false,
      properties: {
        label: { type: "string" },
        predicate: { type: "string" },
        rows: { type: "array", items: { type: "array", items: valueSchema } },
      },
    },
    {
      type: "object",
      required: ["label", "bindings"],
      additionalProperties: false,
      properties: {
        label: { type: "string" },
        bindings: { type: "array", items: { type: "object", additionalProperties: valueSchema } },
      },
    },
  ],
};
export const assertionResultSchema = {
  type: "object",
  required: [
    "passed",
    "comparison",
    "negated",
    "predicate",
    "expected",
    "actual",
    "text",
    "position",
  ],
  additionalProperties: false,
  properties: {
    passed: { type: "boolean" },
    comparison: { type: "string", enum: ["nonempty", "equals", "contains"] },
    negated: { type: "boolean" },
    predicate: { type: "string" },
    expected: { type: "array", items: predicateSchema },
    actual: { type: "array", items: predicateSchema },
    text: { type: "string" },
    position: { type: "integer" },
  },
};
/** Format a UTF-16 byte/character offset as `file:line:column` for CLI diagnostics. */
export function formatLocation(file: string, source: string, position: number): string {
  const lines = source.slice(0, position).split(/\r\n|\r|\n/);
  return `${file}:${lines.length}:${lines.at(-1)!.length + 1}`;
}

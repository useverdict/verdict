import Ajv from "ajv";
import { parseDocument } from "yaml";

export const operations = [
  "can",
  "enforce",
  "enumerate",
  "filter",
  "sql.exists",
  "sql.enumerate",
] as const;
export type Operation = (typeof operations)[number];

export type SDKConfig = {
  version: 1;
  policy: string;
  go: {
    package: string;
    out: string;
    driver: "pgx/v5" | "stdsql" | "adapter";
    uuid_type: "google/uuid" | "pgtype" | "string";
    id_types: "raw" | "newtype";
    use_search_path: boolean;
    emit_test_fake: boolean;
    test_package?: string;
    authorize: Record<string, { actions: "*" | string[]; operations: Operation[] }>;
    queries: { name: string; query: string; inputs?: string[]; mode: "check" | "query" }[];
  };
};

const nonempty = { type: "string", minLength: 1 };
const identifier = { type: "string", pattern: "^[A-Za-z][A-Za-z0-9_]*$" };
const identifiers = { type: "array", uniqueItems: true, items: identifier };
const validate = new Ajv({ useDefaults: true, allErrors: true }).compile<SDKConfig>({
  type: "object",
  additionalProperties: false,
  required: ["version", "policy", "go"],
  properties: {
    version: { const: 1 },
    policy: nonempty,
    go: {
      type: "object",
      additionalProperties: false,
      required: ["package", "out"],
      properties: {
        package: identifier,
        out: nonempty,
        test_package: identifier,
        driver: { enum: ["pgx/v5", "stdsql", "adapter"], default: "pgx/v5" },
        uuid_type: { enum: ["google/uuid", "pgtype", "string"], default: "google/uuid" },
        id_types: { enum: ["raw", "newtype"], default: "raw" },
        use_search_path: { type: "boolean", default: false },
        emit_test_fake: { type: "boolean", default: false },
        authorize: {
          type: "object",
          default: {},
          propertyNames: identifier,
          additionalProperties: {
            type: "object",
            additionalProperties: false,
            required: ["actions", "operations"],
            properties: {
              actions: {
                anyOf: [
                  { const: "*" },
                  { type: "array", minItems: 1, uniqueItems: true, items: nonempty },
                ],
              },
              operations: {
                type: "array",
                minItems: 1,
                uniqueItems: true,
                items: { enum: operations },
              },
            },
          },
        },
        queries: {
          type: "array",
          default: [],
          items: {
            type: "object",
            additionalProperties: false,
            required: ["name", "query", "mode"],
            properties: {
              name: { type: "string", pattern: "^[A-Z][A-Za-z0-9_]*$" },
              query: nonempty,
              mode: { enum: ["check", "query"] },
              inputs: identifiers,
            },
          },
        },
      },
    },
  },
});

export const goKeywords = new Set(
  "break default func interface select case defer go map struct chan else goto package switch const fallthrough if range type continue for import return var".split(
    " ",
  ),
);

export function parseConfig(source: string): SDKConfig {
  const document = parseDocument(source, { strict: true, uniqueKeys: true });
  if (document.errors.length)
    throw new Error(document.errors.map(({ message }) => message).join("\n"));
  const value: unknown = document.toJS({ maxAliasCount: 0 });
  if (!validate(value))
    throw new Error(
      validate.errors
        ?.map(({ instancePath, message }) => `${instancePath || "/"} ${message}`)
        .join("\n"),
    );
  if (
    goKeywords.has(value.go.package) ||
    (value.go.test_package && goKeywords.has(value.go.test_package))
  ) {
    throw new Error("Go package names cannot be reserved keywords");
  }
  if (Object.keys(value.go.authorize).length + value.go.queries.length === 0)
    throw new Error("Declare at least one authorization resource or query");
  return value;
}

export function goName(name: string) {
  return name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => (word.toLowerCase() === "id" ? "ID" : word[0].toUpperCase() + word.slice(1)))
    .join("");
}

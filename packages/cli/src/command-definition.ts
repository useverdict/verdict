import type { ArgsDef, ParsedArgs } from "citty";
import type { JSONSchemaType } from "ajv";

export type InvocationArgs = { _: string[] } & Record<
  string,
  string | number | boolean | string[] | undefined
>;

export type HumanRecord = { stream: "stdout" | "stderr"; text: string; newline?: boolean };
export type CommandOutcome<Result> = { result: Result; exitCode: 0 | 1 };
export type CommandContext = Record<string, never>;
export type ResultContract =
  | { kind: "json-schema"; schema: object; example?: unknown }
  | { kind: "protobuf"; reference: string; projection: string; encoding: string; example?: unknown }
  | { kind: "source" | "process" | "group" | "unavailable"; description: string };
export type CommandInput = {
  file: boolean;
  stdin: boolean;
  description: string;
  constraints?: string[];
  fileSchema?: Record<string, unknown>;
};
export type CommandMetadata = {
  path: string[];
  aliases: string[][];
  summary: string;
  description: string;
  examples: string[];
  intentPhrases?: string[];
  scope: "local";
  effects: string[];
  availability: { status: "available" } | { status: "unavailable"; reason: string };
  args: ArgsDef;
  input: CommandInput;
  result: ResultContract;
  variadic?: string;
  /** Command-specific exit results; operational failures use status 1. */
  exitStatuses?: string[];
};
export type FiniteArgs = ArgsDef & { json: ArgsDef[string] & { type: "boolean" } };
export type FiniteDefinition<A extends FiniteArgs, Input, Result, Json> = CommandMetadata & {
  kind: "finite";
  result:
    | Exclude<ResultContract, { description: string }>
    | { kind: "unavailable"; description: string };
  args: A;
  normalize: (args: ParsedArgs<A>) => Input | Promise<Input>;
  handler: (
    input: Input,
    context: CommandContext,
  ) => Promise<CommandOutcome<Result>> | CommandOutcome<Result>;
  project: (result: Result) => Json;
  human: (result: Result) => HumanRecord[];
};
export type PreparedFinite = (context: CommandContext) => Promise<{
  json: unknown;
  human: HumanRecord[];
  exitCode: 0 | 1;
}>;
export type RegisteredFinite = CommandMetadata & {
  kind: "finite";
  args: FiniteArgs;
  prepare: (args: InvocationArgs) => Promise<PreparedFinite>;
};
export type GroupDefinition = CommandMetadata & { kind: "group"; children: string[][] };
export type ProcessContext = { write: (record: HumanRecord) => void };
export type StreamOutcome = { records: HumanRecord[]; exitCode: 0 | 1 };
export type StreamDefinition<A extends ArgsDef, Input> = CommandMetadata & {
  args: A & { json?: never };
  stdout: string;
  lifecycle: string;
  normalize: (args: ParsedArgs<A>) => Input | Promise<Input>;
} & (
    | {
        kind: "raw";
        result: { kind: "source"; description: string };
        handler: (input: Input, context: ProcessContext) => Promise<StreamOutcome>;
      }
    | {
        kind: "process";
        result: { kind: "process"; description: string };
        handler: (input: Input, context: ProcessContext) => Promise<void>;
      }
  );
export type RegisteredStream = CommandMetadata & {
  kind: "raw" | "process";
  stdout: string;
  lifecycle: string;
  prepare: (
    args: InvocationArgs,
  ) => Promise<
    (context: ProcessContext) => Promise<{ records: HumanRecord[]; exitCode: 0 | 1 } | void>
  >;
};
export type CommandDefinition = RegisteredFinite | GroupDefinition | RegisteredStream;

export function defineStreamDefinition<const A extends ArgsDef, Input>(
  definition: StreamDefinition<A, Input>,
): StreamDefinition<A, Input> & RegisteredStream {
  return {
    ...definition,
    async prepare(args: InvocationArgs) {
      const input = await definition.normalize(args as ParsedArgs<A>);
      return (context: ProcessContext) => definition.handler(input, context);
    },
  };
}

export function defineCommandDefinition<const A extends FiniteArgs, Input, Result, Json>(
  definition: FiniteDefinition<A, Input, Result, Json>,
): FiniteDefinition<A, Input, Result, Json> & RegisteredFinite {
  return {
    ...definition,
    async prepare(parsed) {
      const input = await definition.normalize(parsed as ParsedArgs<A>);
      const prepared = async (context: CommandContext) => {
        const outcome = await definition.handler(input, context);
        return {
          json: definition.project(outcome.result),
          human: definition.human(outcome.result),
          exitCode: outcome.exitCode,
        };
      };
      return prepared;
    },
  };
}

export type OperationalErrorCode =
  | "invalid-arguments"
  | "io-error"
  | "unavailable"
  | "internal-error";
export type OperationalError = { error: { code: OperationalErrorCode; message: string } };
export const operationalErrorSchema: JSONSchemaType<OperationalError> = {
  type: "object",
  required: ["error"],
  additionalProperties: false,
  properties: {
    error: {
      type: "object",
      required: ["code", "message"],
      additionalProperties: false,
      properties: {
        code: {
          type: "string",
          enum: ["invalid-arguments", "io-error", "unavailable", "internal-error"],
        },
        message: { type: "string" },
      },
    },
  },
};
export class CommandFailure extends Error {
  constructor(
    readonly code: OperationalErrorCode,
    message: string,
  ) {
    super(message);
  }
}

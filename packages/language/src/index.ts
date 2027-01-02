import { inlineScalarConstants, scalarScope } from "./scalars.js";
import type { ScalarDefinition } from "./ast.js";
import type { FactSourcePhysicalTypes, ProgramFactSource } from "@useverdict/engine";
export type {
  ProgramFactSource,
  LogicalSourceTerm,
  ContextDeclaration,
  StorageMetadata,
} from "./storage.js";
import { compileStorage, createFactSources as sortedFactSources } from "./storage.js";
import type { StorageMetadata } from "./storage.js";
export {
  composeAuthorizationRules,
  authorizationPredicate,
  validateAuthorizationContextFacts,
  validateAuthorizationSources,
  validateClientProfile,
} from "./authorization.js";
// verdict-language: lexer, parser, and compiler for the Verdict language.
// Compiles programs and scripts into logical rules, facts, and queries.

export { primitiveQualifierType, reservedIdentityTypeMessage } from "@useverdict/engine";
export type { DataInvariantDescription } from "./invariants.js";
export { describeProgram, type ProgramDescription } from "./describe.js";
export { lex, LexError } from "./lexer.js";
export { parse, parseProgram, parseQuery, ParseError } from "./parser.js";
export { compile, CompileError } from "./compiler.js";
export {
  validateProgramNegation,
  validateProgramProfiles,
  resolveProgramProfile,
  resolveValidationOptions,
  type ExecutionMode,
  type ValidationProfile,
  type NegationValidation,
  type ProgramValidationOptions,
} from "./validation-directives.js";
export { validateProgramWarnings, type ProgramWarning } from "./warnings.js";
export { validateCacheableNegation } from "./cacheable-negation.js";
export {
  validateProgramFacts,
  validateProgramDeclarations,
  validateScript,
  validateForTooling,
  type ValidationError,
} from "./validate.js";
export type { ParseResult, ProgramParseResult } from "./parser.js";
export type {
  ProgramNode,
  WhereNode,
  ProgramQueryNode,
  ProgramAssertionNode,
  ProgramMutationNode,
  ScalarDefinition,
  ScalarAssignment,
  QueryBlockNode,
  TestBlockNode,
  VerifyBlockNode,
  VerifyStatement,
  FactDeclarationNode,
  FactDeclarationType,
  ClauseNode,
  PredicateNode,
  BodyNode,
  NotNode,
  AndNode,
  OrNode,
  TermNode,
  ConstantNode,
  RuntimeNode,
  IdentityNode,
  VariableNode,
  QualifiedVariableNode,
  PropertyAccessNode,
} from "./ast.js";
export type { Span } from "./span.js";

import { resolveValidationOptions } from "./validation-directives.js";
import type { ProgramValidationOptions, ValidationProfile } from "./validation-directives.js";
import { stringifyValues } from "@useverdict/values";
import {
  buildFactKey,
  type Fact,
  type DataInvariant,
  type GroundTerm,
  type Query,
  type Rule,
  type Condition,
} from "@useverdict/engine";
import type {
  PredicateNode,
  ProgramNode,
  FactDeclarationNode,
  FactDeclarationType,
} from "./ast.js";
import type { Span } from "./span.js";
import { parse, parseProgram, ParseError } from "./parser.js";
import { compile, compileBody, compilePredicate } from "./compiler.js";
import { compileInvariants } from "./invariants.js";
import { buildRuleProvenance } from "./provenance.js";
import { validateProgramDeclarations, validateScript, type ValidationError } from "./validate.js";

/** Logical fact position type; unresolved declarations remain advisory descriptors. */
export type CompiledFactDeclarationType = (
  | { readonly kind: "literal"; readonly value: GroundTerm; readonly span: Span }
  | { readonly kind: "identity"; readonly type: string; readonly span: Span }
  | {
      readonly kind: "constant";
      readonly valueType: "number" | "string" | "boolean";
      readonly span: Span;
    }
  | { readonly kind: "primitive" | "any"; readonly span: Span }
) & { readonly variableName?: string };

/** One complete advisory signature. Repeated predicates retain each alternative. */
export type CompiledFactDeclaration = {
  readonly name: string;
  readonly arity: number;
  readonly types: readonly CompiledFactDeclarationType[];
  readonly span: Span;
};

/** Compiled declarative clauses and advisory declarations from one program. */
export type CompiledProgram = StorageMetadata & {
  readonly profile: ValidationProfile;
  readonly clauses: Rule[];
  readonly dataInvariants: readonly DataInvariant[];
  readonly runtimeConstants: readonly string[];
  readonly factDeclarations: readonly CompiledFactDeclaration[];
};

/**
 * Parse a single clause from Verdict source text into the engine's public Rule DTO.
 * Pass the returned one-element array as ProgramDefinition.rules to
 * engine.createProgram.
 * Throws ParseError if the source is syntactically invalid.
 *
 * Note: single-clause parsing skips whole-program validation
 * because those checks require the full program. Use parseAndCompileProgram for
 * complete validation.
 */
export function parseAndCompile(source: string): Rule[] {
  const result = parse(source);
  if (!result.ok) throw new ParseError(result.error.message, result.error.position);
  return [compile(result.clause)];
}

/**
 * Parse a complete program from source text into the engine's public Rule DTOs.
 * Pass the returned array as ProgramDefinition.rules to engine.createProgram.
 * Throws ParseError if the source is syntactically invalid.
 * @param source Complete program source.
 * @param options Host validation overrides; omitted options honor file-wide directives.
 * @returns Compiled rules after cumulative validation.
 * Throws ProgramValidationError if the program has semantic errors (unsupported argument counts,
 * unsafe variables, type conflicts, etc.).
 */
export function parseAndCompileProgramRules(
  source: string,
  options: ProgramValidationOptions = {},
): Rule[] {
  return parseAndCompileProgram(source, options).clauses.map(({ head, body, ...extra }) => ({
    head,
    body,
    ...("tags" in extra ? { tags: extra.tags } : {}),
  }));
}

/**
 * Compile a complete program and retain its advisory fact declarations.
 * Declarations do not constrain rules or fact writes. Concrete primitive declarations use
 * logical constant types; `int` maps to `number` while retaining integer semantics.
 * `primitive` and `*` remain unresolved descriptors for consumers to interpret.
 * @param source Complete program source, including optional fact declarations.
 * @param options Host validation overrides and optional mapping positions. Defaults honor source directives.
 * @returns Validated rules, the effective profile, and fact signatures with source spans.
 * @throws ParseError When source syntax is invalid.
 * @throws ProgramValidationError When cumulative semantic validation fails.
 */
export function parseAndCompileProgram(
  source: string,
  options: ProgramValidationOptions & { readonly sourceProvenance?: boolean } = {},
): CompiledProgram {
  const result = parseProgram(source, {
    skipVerification: options.hostMode !== undefined,
    programSyntax: options.hostMode !== undefined,
  });
  if (!result.ok) throw result.error;

  return compileProgram(
    result.program,
    options,
    options.sourceProvenance ? source : undefined,
    source,
  );
}

/** Extract table mappings from program source or a compiled program. */
export function createFactSources(
  source: string,
  options?: ProgramValidationOptions & { readonly sourceProvenance?: boolean },
): readonly ProgramFactSource[];
export function createFactSources<Database extends keyof FactSourcePhysicalTypes>(
  document: StorageMetadata,
  database?: Database,
): readonly ProgramFactSource<Database>[];
export function createFactSources(
  input: string | StorageMetadata,
  options?:
    | (ProgramValidationOptions & { readonly sourceProvenance?: boolean })
    | keyof FactSourcePhysicalTypes,
): readonly ProgramFactSource[] {
  if (typeof input === "string") {
    return sortedFactSources(
      parseAndCompileProgram(input, typeof options === "object" ? options : undefined),
    );
  }
  return sortedFactSources(input, typeof options === "string" ? options : undefined);
}

/**
 * Validate and compile an already parsed program with the host's selected profile.
 * @param program AST returned by parseProgram.
 * @param options Host validation overrides and external sources.
 * @param sourceForProvenance Original source text when mappings should include positions.
 * @returns Compiled rules, storage metadata, and the effective validation profile.
 */
export function compileProgram(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
  sourceForProvenance?: string,
  sourceText?: string,
): CompiledProgram {
  const errors = validateProgramDeclarations(program, options);
  if (errors.length > 0) throw new ProgramValidationError(errors);

  const { errors: storageErrors, ...storage } = compileStorage(
    program,
    options.sources,
    sourceForProvenance === undefined
      ? undefined
      : (offset) => {
          const lines = sourceForProvenance.slice(0, offset).split(/\r\n|\r|\n/);
          return { line: lines.length, column: lines.at(-1)!.length + 1 };
        },
    undefined,
    options.hostMode === "managed" || options.hostMode === "test",
  );
  if (storageErrors.length) throw new ProgramValidationError(storageErrors);
  const definitions = scalarScope(program);
  const runtimeTypes = declaredRuntimeTypes(definitions);
  const inlined = inlineScalarConstants(program, definitions);
  const commentSource = sourceText ?? sourceForProvenance;
  return {
    ...storage,
    dataInvariants: compileInvariants(program, inlined),
    profile: resolveValidationOptions(program, { ...options, mode: "program" }).profile,
    clauses: inlined.clauses.map((clause, index) => {
      const rule = compile(clause, runtimeTypes);
      const original = program.clauses[index] ?? clause;
      return {
        ...rule,
        provenance: buildRuleProvenance(original, program.comments ?? [], commentSource),
      };
    }),
    runtimeConstants: program.scalarDefinitions
      .filter(({ kind }) => kind === "const")
      .map(({ name }) => name),
    factDeclarations: compileFactDeclarations(program.factDeclarations),
  };
}

/** A query retains presentation demand independently of engine matching terms. */
export type CompiledScriptQuery = {
  readonly query: Query;
  readonly projection: readonly string[];
  readonly label?: string;
  readonly span: Span;
};

/** A full predicate-set comparison, independent of printed query projection. */
export type CompiledAssertion = {
  readonly query: Query;
  readonly comparison: "nonempty" | "equals" | "contains";
  readonly negated: boolean;
  readonly expected: Query[];
  readonly span: Span;
  readonly text: string;
};

/** Only local declarations are compiled here; the runtime supplies inherited state. */
export type CompiledTest = {
  readonly name: string;
  readonly span: Span;
  readonly program: CompiledScript;
};

/** A read-only query scope; only local declarations are compiled. */
export type CompiledQueryBlock = {
  readonly label?: string;
  readonly span: Span;
  readonly program: CompiledScript;
};

/** One ground fact batch; the store applies deletions before insertions atomically. */
export type CompiledMutation = {
  readonly kind: "commit" | "delete";
  readonly inserts: (Query & { tags?: string[] })[];
  readonly deletes: (Query & { tags?: string[] })[];
  readonly span: Span;
};

/** A validated script with ground facts separated from executable rules. */
export type CompiledScript = {
  readonly profile: ValidationProfile;
  readonly rules: (Rule & { tags?: string[] })[];
  readonly dataInvariants?: readonly DataInvariant[];
  readonly facts: (Fact & { tags?: string[] })[];
  readonly queries: CompiledScriptQuery[];
  readonly queryBlocks: CompiledQueryBlock[];
  readonly assertions: CompiledAssertion[];
  readonly mutations: CompiledMutation[];
  readonly tests: CompiledTest[];
  readonly assumptions?: {
    span: Span;
    constraint: Condition;
    body?: Condition;
    label?: string;
    dataInvariant?: { id: string; rationale?: string };
  }[];
  readonly scalarAssignments?: {
    readonly name: string;
    readonly value: GroundTerm;
    readonly span: Span;
  }[];
};

/**
 * Compile a script using its source or host-selected profile.
 * Ground facts are idempotent and belong in asserted storage rather than the evaluator.
 * @param source Complete file containing supported declarations and imperative statements, including tests.
 * @param options Optional host override for the validation profile.
 * @returns Local declarations, imperative operations, and isolated test definitions with source positions.
 * @throws ParseError When source syntax is invalid.
 * @throws ProgramValidationError When rule or query semantics are invalid.
 */
export function parseAndCompileScript(
  source: string,
  options?: { profile?: ValidationProfile },
): CompiledScript {
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  return compileScript(parsed.program, source, options);
}

/**
 * Validate and compile a parsed script.
 * @param program AST returned by parseProgram.
 * @param source Original complete source used to retain assertion text and positions.
 * @param options Optional host override for the validation profile.
 * @returns Local facts, rules, imperative operations, and independently compiled test scopes.
 */
export function compileScript(
  program: ProgramNode,
  source: string,
  options: { profile?: ValidationProfile } = {},
): CompiledScript {
  const errors = validateScript(program, options);
  if (errors.length) throw new ProgramValidationError(errors);
  const { profile } = resolveValidationOptions(program, options);
  return compileScriptScope(program, source, profile);
}

function compileScriptScope(
  scope: ProgramNode,
  source: string,
  profile: ValidationProfile,
  inherited?: ReadonlyMap<string, ScalarDefinition>,
): CompiledScript {
  const definitions = scalarScope(scope, inherited);
  const runtimeTypes = declaredRuntimeTypes(definitions);
  const originalScope = scope;
  scope = inlineScalarConstants(scope, definitions);
  const rules: (Rule & { tags?: string[] })[] = [];
  const facts = new Map<string, Fact & { tags?: string[] }>();
  const compileItem = (head: PredicateNode & { tags?: string[] }) => ({
    ...compilePredicate(head, runtimeTypes),
    ...(head.tags && { tags: head.tags }),
  });
  for (const node of scope.clauses) {
    const rule = compile(node, runtimeTypes);
    if (
      !rule.body &&
      rule.head.terms.every((term) => term.kind === "identity" || term.kind === "constant")
    ) {
      const fact = { ...rule.head, ...(node.tags && { tags: node.tags }) } as Fact & {
        tags?: string[];
      };
      // A bare assertion owns the tuple independently of any tagged assertions.
      const key = (node.tags?.length ? "tagged:" : "bare:") + buildFactKey(fact);
      const previous = facts.get(key);
      if (previous?.tags && node.tags)
        fact.tags = [...new Set([...previous.tags, ...node.tags])].sort();
      facts.set(key, fact);
    } else rules.push({ ...rule, ...(node.tags && { tags: node.tags }) });
  }
  return {
    profile,
    ...(scope.assumptions?.some((item) => item.dataInvariant) && {
      dataInvariants: compileInvariants(originalScope, scope),
    }),
    ...(scope.assumptions?.length && {
      assumptions: scope.assumptions.map(({ span, constraint, body, label, dataInvariant }) => ({
        span,
        label,
        dataInvariant,
        constraint: compileBody(constraint, runtimeTypes),
        body: body && compileBody(body, runtimeTypes),
      })),
    }),
    scalarAssignments: scope.scalarAssignments.map(({ name, value, span }) => ({
      name,
      span,
      value:
        value.kind === "identity"
          ? { kind: "identity", type: value.typeName, id: value.id }
          : { kind: "constant", value: value.value },
    })),
    rules,
    facts: [...facts.values()],
    queries: scope.queries.map(({ predicate, projection, label, span }) => ({
      query: compile({ kind: "clause", head: predicate, body: undefined, label, span }).head,
      projection,
      ...(label === undefined ? {} : { label }),
      span,
    })),
    assertions: scope.assertions.map(({ predicate, comparison, negated, expected, span }) => ({
      query: compile({ kind: "clause", head: predicate, body: undefined, label: undefined, span })
        .head,
      comparison,
      negated,
      expected: expected.map(compileItem),
      span,
      text: source.slice(span.start, span.end),
    })),
    mutations: scope.mutations.map(({ kind, inserts, deletes, span }) => ({
      kind,
      inserts: inserts.map(compileItem),
      deletes: deletes.map(compileItem),
      span,
    })),
    queryBlocks: scope.queryBlocks.map(({ label, scope, span }) => ({
      label,
      span,
      program: compileScriptScope(scope, source, profile, definitions),
    })),
    tests: scope.tests.map(({ name, scope, span }) => ({
      name,
      span,
      program: compileScriptScope(scope, source, profile, definitions),
    })),
  };
}

/**
 * Thrown when parsed program content has semantic validation errors.
 * Carries all errors so the caller can report them at once.
 */
export class ProgramValidationError extends Error {
  readonly errors: ValidationError[];

  constructor(errors: ValidationError[]) {
    const summary = errors.map((e) => e.message).join("; ");
    super(`Program validation failed: ${summary}`);
    this.name = "ProgramValidationError";
    this.errors = errors;
  }
}

/** Deduplicate signatures by constraints and exact values while preserving the first source labels. */
function compileFactDeclarations(declarations: FactDeclarationNode[]): CompiledFactDeclaration[] {
  const unique = new Map<string, CompiledFactDeclaration>();
  for (const declaration of declarations.map(compileFactDeclaration)) {
    const key = stringifyValues([
      declaration.name,
      declaration.types.map(
        ({ span: _span, variableName: _variableName, ...constraint }) => constraint,
      ),
    ]);
    if (!unique.has(key)) unique.set(key, declaration);
  }
  return [...unique.values()];
}

/** Normalize a full signature without merging independently declared alternatives. */
function compileFactDeclaration(declaration: FactDeclarationNode): CompiledFactDeclaration {
  return {
    name: declaration.name,
    arity: declaration.types.length,
    types: declaration.types.map((type) => ({
      ...compileFactDeclarationType(type),
      ...(type.variableName === undefined ? {} : { variableName: type.variableName }),
    })),
    span: declaration.span,
  };
}

/** Normalize primitive spellings while retaining identity qualifiers and diagnostics. */
function compileFactDeclarationType(declaration: FactDeclarationType): CompiledFactDeclarationType {
  switch (declaration.kind) {
    case "literal": {
      const term = declaration.term;
      const value: GroundTerm =
        term.kind === "identity"
          ? { kind: "identity", type: term.typeName, id: term.id }
          : { kind: "constant", value: term.value };
      return { kind: "literal", value, span: declaration.span };
    }
    case "identity":
      return { kind: "identity", type: declaration.name, span: declaration.span };
    case "int":
      return { kind: "constant", valueType: "number", span: declaration.span };
    case "timestamptz":
      return { kind: "constant", valueType: "string", span: declaration.span };
    case "string":
    case "boolean":
      return { kind: "constant", valueType: declaration.kind, span: declaration.span };
    case "primitive":
    case "any":
      return { kind: declaration.kind, span: declaration.span };
  }
}

function declaredRuntimeTypes(
  definitions: ReadonlyMap<string, ScalarDefinition>,
): ReadonlyMap<string, string> {
  const types = new Map<string, string>();
  for (const [name, definition] of definitions)
    if (definition.kind === "declare") types.set(name, definition.type);
  return types;
}

/** @deprecated Use ProgramFactSource instead. */
export type PolicyFactSource<
  Database extends keyof FactSourcePhysicalTypes = keyof FactSourcePhysicalTypes,
> = ProgramFactSource<Database>;

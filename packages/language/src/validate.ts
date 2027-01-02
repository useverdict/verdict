import { inlineScalarConstants, scalarScope } from "./scalars.js";
import type { ScalarDefinition } from "./ast.js";
import { comparisonPredicates } from "./cacheable-negation.js";
import { validateInvariants } from "./invariants.js";
import { compileStorage } from "./storage.js";
import { lowerProgramAttributes } from "./attribute-lowering.js";
import { normalizeInteger } from "@useverdict/values";
/**
 * Semantic validation for parsed Verdict programs.
 *
 * Runs after parsing, before compilation. Catches semantic errors that the
 * parser can't detect: unsupported argument counts, unsafe variables, type conflicts.
 * These are hard errors that block compilation.
 */

import { primitiveQualifierType, reservedIdentityTypeMessage } from "@useverdict/engine";
import type { ProgramNode, ClauseNode, PredicateNode, BodyNode, TermNode } from "./ast.js";
import {
  validateProgramProfiles,
  resolveValidationOptions,
  type ProgramValidationOptions,
  type ValidationProfile,
} from "./validation-directives.js";
import { compile } from "./compiler.js";
import { buildFactKey, type Fact } from "@useverdict/engine";
import type { Span } from "./span.js";

export type ValidationError = {
  code?: string;
  message: string;
  span: Span;
};

/**
 * Validate a declarative program and its inherited test scopes.
 *
 * @param program Complete parsed program.
 * @param options Host validation overrides; omitted options honor source directives.
 * @returns Semantic, directive, and selected profile errors.
 * Checks are cumulative — all errors are collected rather than failing
 * on the first one, so the user sees everything at once.
 */
export function validateProgramDeclarations(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
): ValidationError[] {
  const rootStatements = [
    ...program.scalarAssignments.map(({ span }) => ({ span, statement: "Let assignments" })),
    ...program.mutations.map(({ span }) => ({ span, statement: "Mutations" })),
    ...program.assertions.map(({ span }) => ({ span, statement: "Assertions" })),
    ...program.queries.map(({ span }) => ({ span, statement: "Queries" })),
    ...program.queryBlocks.map(({ span }) => ({ span, statement: "Query blocks" })),
  ];
  const errors = rootStatements.map(
    ({ span, statement }): ValidationError => ({
      code: "imperative-program-statement",
      message: `${statement} are not allowed at the top level of a declarative program`,
      span,
    }),
  );
  if (options.hostMode !== undefined) {
    const mode = options.hostMode;
    const logical = mode === "managed" || mode === "test";
    const fail = (message: string, span = program.span) => errors.push({ message, span });
    if (!["", "mapped", "managed", "test"].includes(mode)) fail("Unknown host mode");
    if (mode === "mapped" && !program.database) fail("Mapped mode requires @database");
    if (
      mode === "managed" &&
      !options.ignoreDatabaseDirectives &&
      (program.database ||
        program.factDeclarations.some((d) => d.annotations?.some((a) => a.kind === "table")))
    )
      fail("Physical mappings require ignoreDatabaseDirectives");
    for (const declaration of program.factDeclarations) {
      if (mode === "mapped" && !declaration.annotations?.length)
        fail("Expected @table or @context", declaration.span);
      for (const type of declaration.types)
        if (type.variableName && type.kind === "any")
          fail("Expected a declaration type", type.span);
      for (const annotation of declaration.annotations ?? []) {
        if (
          !logical &&
          annotation.kind === "table" &&
          annotation.primaryKey &&
          !annotation.columns.some((c) => c.column === annotation.primaryKey)
        )
          fail("Unknown primary key", annotation.span);
      }
    }
    const graph = new Map<string, string[]>();
    const negatives: [string, string, Span][] = [];
    for (const clause of program.clauses) {
      const key = clause.head.name + "/" + clause.head.args.length;
      const edges = graph.get(key) ?? [];
      graph.set(key, edges);
      const visit = (body: BodyNode, negative = false): void => {
        if (body.kind === "predicate") {
          const target = body.name + "/" + body.args.length;
          edges.push(target);
          if (negative) negatives.push([key, target, body.span]);
        } else if (body.kind === "not") visit(body.operand, !negative);
        else if (body.kind === "and" || body.kind === "or")
          body.operands.forEach((part) => visit(part, negative));
      };
      if (clause.body) visit(clause.body);
    }
    for (const [head, target, span] of negatives) {
      const seen = new Set([target]);
      for (const node of seen) for (const edge of graph.get(node) ?? []) seen.add(edge);
      if (seen.has(head)) fail("Negative cycle", span);
    }
    for (const clause of program.clauses) {
      const check = (term: TermNode) => {
        if (term.kind === "variable" && term.name.startsWith("_"))
          fail("Invalid variable", term.span);
        if (term.kind === "qualified-variable" && term.variable.name.startsWith("_"))
          fail("Invalid variable", term.span);
      };
      clause.head.args.forEach(check);
      if (clause.body) visitBodyTerms(clause.body, check);
    }
    const policy = {
      ...program,
      tests: [],
      assumptions: program.assumptions?.filter((item) => item.dataInvariant),
      verifications: [],
    };
    return [...errors, ...validateDeclarations(policy, { ...options, mode: "program" }, false)];
  }
  return [...errors, ...validateDeclarations(program, { ...options, mode: "program" }, false)];
}

function validateDeclarations(
  program: ProgramNode,
  options: ProgramValidationOptions,
  script: boolean,
  inherited?: { program: ProgramNode; definitions: ReadonlyMap<string, ScalarDefinition> },
): ValidationError[] {
  const definitions = scalarScope(program, inherited?.definitions);
  const errors = checkScalarDefinitions(program, definitions);
  program = inlineScalarConstants(program, definitions);
  if (inherited) {
    const parent = inherited.program;
    program = {
      ...program,
      clauses: [...parent.clauses, ...program.clauses],
      factDeclarations: [...parent.factDeclarations, ...program.factDeclarations],
      comments: parent.comments,
      database: parent.database,
      profile: parent.profile,
      profileSpan: parent.profileSpan,
      mutations: [...parent.mutations, ...program.mutations],
    };
  }
  errors.push(...validateScope(program, options, script, definitions));
  if (resolveValidationOptions(program, options).profile !== "general")
    for (const fact of program.factDeclarations)
      if (fact.name === "authorize" && fact.annotations?.length)
        errors.push({
          code: "reserved-authorization-source",
          message: "Predicate authorize is reserved for system authorization",
          span: fact.span,
        });
  for (const block of [...program.tests, ...program.queryBlocks]) {
    errors.push(
      ...validateDeclarations(block.scope, options, script, { program, definitions }).filter(
        (error) => error.code !== "duplicate-policy-fact",
      ),
    );
  }
  const unique = new Map<string, ValidationError>();
  for (const error of errors)
    unique.set(`${error.code}:${error.span.start}:${error.span.end}:${error.message}`, error);
  return [...unique.values()];
}

/**
 * Validate runnable files and their local scopes under the selected profile.
 * @param program Parsed root scope including source directives.
 * @param options Optional host override for the validation profile.
 * @returns Semantic and directive errors across the script.
 */
export function validateScript(
  program: ProgramNode,
  options: { profile?: ValidationProfile } = {},
): ValidationError[] {
  const { mode } = resolveValidationOptions(program, options);
  return validateScriptDeclarations(program, { ...options, mode });
}

/** Validate source using the mode and profile selected for authoring tools. */
export function validateForTooling(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
): ValidationError[] {
  if (options.hostMode !== undefined) return validateProgramDeclarations(program, options);
  const { mode } = resolveValidationOptions(program, options);
  const settings = { ...options, mode };
  return mode === "script"
    ? validateScriptDeclarations(program, settings)
    : validateProgramDeclarations(program, settings);
}

function validateScriptDeclarations(
  program: ProgramNode,
  options: ProgramValidationOptions,
): ValidationError[] {
  return validateDeclarations(program, options, true).filter(
    (error) => error.code !== "duplicate-policy-fact",
  );
}

/**
 * Validate one effective scope, including inherited declarations but no sibling tests.
 * @param program Scope with the declarations available during its execution.
 * @param options Host overrides for the file's effective validation profile.
 * @param script Whether this scope belongs to a runnable script.
 * @returns Declaration, statement, and profile errors with original source positions.
 */
function validateScope(
  program: ProgramNode,
  options: ProgramValidationOptions,
  script: boolean,
  definitions: ReadonlyMap<string, ScalarDefinition>,
): ValidationError[] {
  const errors: ValidationError[] = [];
  program = lowerProgramAttributes(program);
  checkScopeTerms(program, errors, definitions);
  checkFactDeclarationLabels(program, errors);
  checkPredicateTermCounts(program, errors);
  errors.push(...validateProgramFacts(program));
  for (const clause of program.clauses) {
    checkVariableTypeConflicts(clause, errors);
    checkUnsafeHeadVariables(clause, errors);
    checkUnsafeNegationVariables(clause, errors);
  }
  for (const statement of [...program.queries, ...program.assertions]) {
    checkPredicateTermCount(statement.predicate, errors);
    checkVariableTypeConflicts(
      {
        kind: "clause",
        head: statement.predicate,
        body: undefined,
        label: undefined,
        span: statement.span,
      },
      errors,
    );
  }
  for (const assertion of program.assertions) {
    for (const expected of assertion.expected) {
      checkPredicateTermCount(expected, errors);
      for (const term of expected.args) {
        if (!["identity", "integer", "string", "boolean", "runtime"].includes(term.kind))
          errors.push({
            code: "non-ground-assertion-expected",
            message: "Expected assertion predicates must be ground",
            span: term.span,
          });
      }
    }
  }
  for (const mutation of program.mutations) {
    for (const predicate of [...mutation.inserts, ...mutation.deletes]) {
      if (predicate.name) checkPredicateTermCount(predicate, errors);
      if (mutation.deletes.includes(predicate))
        checkVariableTypeConflicts(
          {
            kind: "clause",
            head: predicate,
            body: undefined,
            label: undefined,
            span: predicate.span,
          },
          errors,
        );
      for (const term of predicate.args) {
        if (
          mutation.inserts.includes(predicate) &&
          !["identity", "integer", "string", "boolean", "runtime"].includes(term.kind)
        )
          errors.push({
            code: "non-ground-mutation",
            message: "Fact mutations must contain only ground predicates",
            span: term.span,
          });
        if (term.kind === "integer") {
          try {
            normalizeInteger(term.value);
          } catch (error) {
            errors.push({
              code: "invalid-constant",
              message: error instanceof Error ? error.message : "Invalid integer",
              span: term.span,
            });
          }
        }
      }
    }
  }
  errors.push(...validateProgramProfiles(program, options));
  let storageProgram = script
    ? {
        ...program,
        factDeclarations: program.factDeclarations.filter(({ annotations }) => annotations?.length),
      }
    : program;
  if (
    options.hostMode !== undefined &&
    !storageProgram.database &&
    storageProgram.factDeclarations.some((d) => d.annotations?.length)
  )
    storageProgram.database = options.dialect ?? "sqlite";
  const logicalOnly = options.hostMode === "managed" || options.hostMode === "test";
  errors.push(
    ...compileStorage(storageProgram, options.sources, undefined, definitions, logicalOnly).errors,
  );
  checkUndefinedPredicates(program, options, errors);
  errors.push(...validateInvariants(program, resolveValidationOptions(program, options).profile));
  checkVerifyBlocks(program, options, definitions, errors);
  return errors;
}

/** Validate symbolic statements without imposing rule safety or concrete fixture requirements. */
function checkVerifyBlocks(
  program: ProgramNode,
  options: ProgramValidationOptions,
  definitions: ReadonlyMap<string, ScalarDefinition>,
  errors: ValidationError[],
): void {
  if (!program.verifications?.length && !program.assumptions?.length) return;
  const signatures = new Map(
    program.factDeclarations.map((f) => [f.name + "/" + f.types.length, f.types]),
  );
  const defined = new Set([
    ...signatures.keys(),
    ...program.clauses.map((c) => c.head.name + "/" + c.head.args.length),
  ]);
  if (resolveValidationOptions(program, options).profile !== "general")
    for (const name of ["allow/3", "deny/3", "authorize/3"]) defined.add(name);
  const types = new Set(
    program.factDeclarations.flatMap((f) =>
      f.types.filter((t) => t.kind === "identity").map((t) => t.name),
    ),
  );
  for (const definition of definitions.values()) {
    if (definition.kind === "declare" && !primitiveQualifierType(definition.type))
      types.add(definition.type);
    if (definition.kind === "const" && definition.value.kind === "identity")
      types.add(definition.value.typeName);
  }
  for (const clause of program.clauses) {
    const collect = (term: TermNode) => {
      if (term.kind === "identity") types.add(term.typeName);
      if (term.kind === "qualified-variable") types.add(term.qualifier);
    };
    clause.head.args.forEach(collect);
    if (clause.body) visitBodyTerms(clause.body, collect);
  }
  for (const block of program.verifications ?? []) {
    if (!block.statements.some((s) => s.kind === "assert"))
      errors.push({
        code: "empty-verify",
        message: "A verify block requires at least one assertion",
        span: block.span,
      });
  }
  for (const statement of [
    ...(program.assumptions ?? []).filter((item) => !item.dataInvariant),
    ...(program.verifications ?? []).flatMap((block) => block.statements),
  ]) {
    const variableTypes = new Map<string, string>();
    for (const expression of [statement.constraint, statement.body]) {
      if (!expression) continue;
      visitBodyPredicates(expression, (pred) => {
        checkPredicateTermCount(pred, errors);
        const key = pred.name + "/" + pred.args.length;
        if (!defined.has(key))
          errors.push({
            code: "undefined-predicate",
            message: "Undefined predicate " + key,
            span: pred.span,
          });
        const signature = signatures.get(key);
        pred.args.forEach((term, index) => {
          const type = signature?.[index];
          const expected = type?.kind === "identity" ? type.name : type?.kind;
          const scalar = term.kind === "runtime" ? definitions.get(term.name) : undefined;
          const literal = scalar?.kind === "const" ? scalar.value : term;
          const actual =
            scalar?.kind === "declare"
              ? scalar.type
              : literal.kind === "qualified-variable"
                ? literal.qualifier
                : literal.kind === "identity"
                  ? literal.typeName
                  : literal.kind === "integer"
                    ? "int"
                    : literal.kind === "string" || literal.kind === "boolean"
                      ? literal.kind
                      : undefined;
          const name =
            term.kind === "qualified-variable"
              ? term.variable.name
              : term.kind === "variable"
                ? term.name
                : undefined;
          const concreteExpected =
            expected && !["any", "primitive", "literal"].includes(expected) ? expected : undefined;
          const inferred = actual ?? concreteExpected;
          if (name && inferred) {
            const previous = variableTypes.get(name);
            if (previous && previous !== inferred)
              errors.push({
                code: "conflicting-variable-type",
                message: "Conflicting types for " + name,
                span: term.span,
              });
            variableTypes.set(name, inferred);
          }
          if (concreteExpected && actual && actual !== concreteExpected)
            errors.push({
              code: "argument-type-mismatch",
              message: "Expected " + expected + ", got " + actual,
              span: term.span,
            });
        });
      });
      visitBodyTerms(expression, (term) => {
        if (term.kind === "runtime" && !definitions.has(term.name))
          errors.push(undeclaredScalar(term.name, term.span));
        if (
          term.kind === "qualified-variable" &&
          !primitiveQualifierType(term.qualifier) &&
          !types.has(term.qualifier)
        )
          errors.push({
            code: "unknown-type-qualifier",
            message: "Unknown type " + term.qualifier,
            span: term.span,
          });
      });
    }
  }
}

/** Validate Phase 1 definitions and every Phase 2 assignment against its effective scope. */
function checkScalarDefinitions(
  program: ProgramNode,
  definitions: ReadonlyMap<string, ScalarDefinition>,
): ValidationError[] {
  const errors: ValidationError[] = [];
  const local = new Map<string, ScalarDefinition>();
  for (const definition of program.scalarDefinitions) {
    const { name, span } = definition;
    const previous = local.get(name);
    if (
      previous &&
      (definition.kind !== "declare" ||
        previous.kind !== "declare" ||
        previous.type !== definition.type)
    )
      errors.push({
        code: "conflicting-runtime-variable",
        message: `Conflicting definitions for '$${name}'`,
        span,
      });
    local.set(name, definition);
    if (definition.kind === "declare" && !primitiveQualifierType(definition.type)) {
      const message = reservedIdentityTypeMessage(definition.type);
      if (message) errors.push({ code: "reserved-type-name", message, span });
    }
  }
  for (const { name, value, span } of program.scalarAssignments) {
    const definition = definitions.get(name);
    const type =
      value.kind === "identity" ? value.typeName : value.kind === "integer" ? "int" : value.kind;
    if (!definition) errors.push(undeclaredScalar(name, span));
    else if (definition.kind === "const")
      errors.push({
        code: "immutable-runtime-variable",
        message: `Cannot assign to constant '$${name}'`,
        span,
      });
    else if (definition.type !== type)
      errors.push({
        code: "runtime-variable-type-mismatch",
        message: `Expected ${definition.type} for '$${name}', got ${type}`,
        span,
      });
  }
  return errors;
}

function undeclaredScalar(name: string, span: Span): ValidationError {
  return {
    code: "undeclared-runtime-variable",
    message: `Undeclared runtime variable '$${name}'`,
    span,
  };
}

function checkScopeTerms(
  program: ProgramNode,
  errors: ValidationError[],
  definitions: ReadonlyMap<string, ScalarDefinition>,
): void {
  function check(name: string, span: Span): void {
    const message = reservedIdentityTypeMessage(name);
    if (message) errors.push({ code: "reserved-type-name", message, span });
  }
  function checkTerm(term: TermNode): void {
    if (term.kind === "identity") check(term.typeName, term.span);
    else if (term.kind === "qualified-variable" && !primitiveQualifierType(term.qualifier))
      check(term.qualifier, term.span);
    else if (term.kind === "runtime" && !definitions.has(term.name))
      errors.push(undeclaredScalar(term.name, term.span));
  }
  for (const fact of program.factDeclarations) {
    for (const type of fact.types) {
      if (type.kind === "identity") check(type.name, type.span);
      if (type.kind === "literal") checkTerm(type.term);
    }
  }
  for (const clause of program.clauses) {
    clause.head.args.forEach(checkTerm);
    if (clause.body) visitBodyTerms(clause.body, checkTerm);
  }
  for (const statement of [...program.queries, ...program.assertions])
    statement.predicate.args.forEach(checkTerm);
  for (const assertion of program.assertions)
    for (const expected of assertion.expected) expected.args.forEach(checkTerm);
  for (const mutation of program.mutations)
    for (const predicate of [...mutation.inserts, ...mutation.deletes])
      predicate.args.forEach(checkTerm);
}

/** Documentation labels name independent positions; repetition must not imply unification. */
function checkFactDeclarationLabels(program: ProgramNode, errors: ValidationError[]): void {
  for (const fact of program.factDeclarations) {
    const names = new Set<string>();
    for (const type of fact.types) {
      if (type.variableName === undefined) continue;
      if (names.has(type.variableName))
        errors.push({
          code: "repeated-declaration-variable",
          message: `Repeated declaration variable '${type.variableName}'`,
          span: type.span,
        });
      names.add(type.variableName);
    }
  }
}

function checkUndefinedPredicates(
  program: ProgramNode,
  options: ProgramValidationOptions,
  errors: ValidationError[],
): void {
  if (options.synthesizeUndeclaredFacts) return;
  const sources = program.database ? (options.sources ?? []) : [];
  const defined = new Set([
    ...sources.map(({ predicate, terms }) => `${predicate}/${terms.length}`),
    ...program.factDeclarations.map(({ name, types }) => `${name}/${types.length}`),
    ...program.clauses.map(({ head }) => `${head.name}/${head.args.length}`),
    ...program.mutations.flatMap(({ inserts }) =>
      inserts.map(({ name, args }) => `${name}/${args.length}`),
    ),
  ]);
  for (const { body } of program.clauses) {
    if (!body) continue;
    visitBodyPredicates(body, ({ name, args, span }) => {
      const key = `${name}/${args.length}`;
      if (!defined.has(key) && !(args.length === 2 && comparisonPredicates.has(name)))
        errors.push({
          code: "undefined-predicate",
          message: `Predicate ${key} is undefined`,
          span,
        });
    });
  }
}

/**
 * Every predicate must have between 1 and 3 arguments.
 * 0-arg predicates can't be stored or queried in fact stores.
 * >3-arg predicates exceed engine and fact store support.
 */
function checkPredicateTermCounts(program: ProgramNode, errors: ValidationError[]): void {
  for (const fact of program.factDeclarations) {
    if (fact.types.length < 1 || fact.types.length > 3)
      errors.push({
        message: `Predicates must have between 1 and 3 arguments, got ${fact.types.length}`,
        span: fact.span,
      });
  }
  for (const clause of program.clauses) {
    checkPredicateTermCount(clause.head, errors);
    if (clause.body)
      visitBodyPredicates(clause.body, (pred) => checkPredicateTermCount(pred, errors));
  }
}

function checkPredicateTermCount(pred: PredicateNode, errors: ValidationError[]): void {
  if (pred.args.length < 1 || pred.args.length > 3) {
    errors.push({
      message: `Predicates must have between 1 and 3 arguments, got ${pred.args.length}`,
      span: pred.span,
    });
  }
}

/**
 * Within a single clause, a variable can't have conflicting type qualifiers.
 * e.g. `actor:User` and `actor:Document` in the same rule is an error.
 */
function checkVariableTypeConflicts(clause: ClauseNode, errors: ValidationError[]): void {
  type Annotation = { qualifier?: string; span?: Span };
  const checkScope = (
    body: BodyNode | undefined,
    head: TermNode[],
    inherited: Map<string, Annotation>,
  ): void => {
    const names = new Map(inherited);
    const terms = [...head, ...(body ? directBodyTerms(body) : [])];
    for (const name of collectVariablesFromTerms(terms).keys())
      if (!names.has(name)) names.set(name, {});
    for (const term of terms) {
      if (term.kind !== "qualified-variable") continue;
      const annotation = names.get(term.variable.name)!;
      if (annotation.qualifier !== undefined && annotation.qualifier !== term.qualifier)
        errors.push({
          code: "conflicting-variable-types",
          message: `Variable '${term.variable.name}' has conflicting type qualifiers: '${annotation.qualifier}' and '${term.qualifier}'`,
          span: term.span,
        });
      else {
        annotation.qualifier = term.qualifier;
        annotation.span = term.span;
      }
    }
    const visit = (node: BodyNode): void => {
      if (node.kind === "not") checkScope(node.operand, [], names);
      else if (node.kind === "and" || node.kind === "or") node.operands.forEach(visit);
    };
    if (body) visit(body);
  };
  checkScope(clause.body ?? undefined, clause.head.args, new Map());
}

/** Collect a lexical scope's term occurrences without entering nested NOT scopes. */
function directBodyTerms(body: BodyNode): TermNode[] {
  if (body.kind === "not") return [];
  if (body.kind === "predicate") return body.args;
  if (body.kind === "comparison") return [body.left, body.right];
  return body.operands.flatMap(directBodyTerms);
}

/**
 * Ground facts (clauses with no body) must have all-ground heads — a variable
 * in a bodyless clause head has no binding source and can't be resolved.
 *
 * Head variables that don't appear in a positive body condition are legal
 * (they act as wildcards, e.g. `allow(actor, action, resource) if is_admin(actor)`),
 * so the with-body case is left to the LSP as a warning rather than a hard error.
 */
function checkUnsafeHeadVariables(clause: ClauseNode, errors: ValidationError[]): void {
  if (clause.body) return;

  const headVars = collectVariablesFromTerms(clause.head.args);

  for (const [name, span] of headVars) {
    errors.push({
      message: `Unsafe variable '${name}' in rule head: not bound by a positive body condition`,
      span,
    });
  }
}

/** Negation may bind existential locals, but local comparisons still need a binding source. */
function checkUnsafeNegationVariables(clause: ClauseNode, errors: ValidationError[]): void {
  if (!clause.body) return;
  const bindingNames = (body: BodyNode, incoming: Set<string> = new Set()): Set<string> => {
    if (body.kind === "not") return new Set(incoming);
    if (body.kind === "predicate")
      return new Set([...incoming, ...collectVariablesFromTerms(body.args).keys()]);
    if (body.kind === "comparison") {
      const left = collectVariablesFromTerms([body.left]),
        right = collectVariablesFromTerms([body.right]);
      if (
        body.operator === "eq" &&
        ([...left.keys()].every((name) => incoming.has(name)) ||
          [...right.keys()].every((name) => incoming.has(name)))
      )
        return new Set([...incoming, ...left.keys(), ...right.keys()]);
      return new Set(incoming);
    }
    if (body.kind === "or") {
      const children = body.operands.map((child) => bindingNames(child, incoming));
      return new Set(
        [...(children[0] ?? incoming)].filter((name) => children.every((child) => child.has(name))),
      );
    }
    let bound = new Set(incoming);
    while (true) {
      const next = body.operands.reduce((bound, child) => bindingNames(child, bound), bound);
      if (next.size === bound.size) return next;
      bound = next;
    }
  };
  const walk = (body: BodyNode, inherited: Set<string>): void => {
    if (body.kind === "not") {
      const available = bindingNames(body.operand, inherited);
      for (const [name, span] of collectVariablesFromTerms(directBodyTerms(body.operand))) {
        if (!available.has(name))
          errors.push({
            code: "unsafe-negation-variable",
            message: `Unsafe variable '${name}': not bound inside its negated condition`,
            span,
          });
      }
      walk(body.operand, available);
    } else if (body.kind === "and" || body.kind === "or") {
      for (const child of body.operands) walk(child, inherited);
    }
  };
  walk(
    clause.body,
    new Set([...collectVariablesFromTerms(clause.head.args).keys(), ...bindingNames(clause.body)]),
  );
}

// --- Helpers ---

/**
 * Collect all variable names from a list of term nodes.
 * Returns a map from variable name to the span of its first occurrence.
 */
function collectVariablesFromTerms(terms: TermNode[]): Map<string, Span> {
  const vars = new Map<string, Span>();
  for (const term of terms) {
    if (term.kind === "variable" && !vars.has(term.name)) {
      vars.set(term.name, term.span);
    } else if (term.kind === "qualified-variable" && !vars.has(term.variable.name)) {
      vars.set(term.variable.name, term.span);
    }
  }
  return vars;
}

/** Visit all predicate nodes in a body expression. */
function visitBodyPredicates(body: BodyNode, visit: (pred: PredicateNode) => void): void {
  switch (body.kind) {
    case "predicate":
      visit(body);
      break;
    case "not":
      visitBodyPredicates(body.operand, visit);
      break;
    case "and":
    case "or":
      for (const operand of body.operands) visitBodyPredicates(operand, visit);
      break;
    case "comparison":
      break;
  }
}

/** Visit all term nodes in a body expression. */
function visitBodyTerms(body: BodyNode, visit: (term: TermNode) => void): void {
  switch (body.kind) {
    case "predicate":
      for (const arg of body.args) visit(arg);
      break;
    case "comparison":
      visit(body.left);
      visit(body.right);
      break;
    case "not":
      visitBodyTerms(body.operand, visit);
      break;
    case "and":
    case "or":
      for (const operand of body.operands) visitBodyTerms(operand, visit);
      break;
  }
}

/** Validate ground declarations and detect duplicates for policy admission. */
export function validateProgramFacts(program: ProgramNode): ValidationError[] {
  const seen = new Set<string>(),
    errors: ValidationError[] = [];
  for (const clause of program.clauses) {
    if (
      clause.body ||
      clause.head.args.some(
        (term) =>
          term.kind === "variable" || term.kind === "qualified-variable" || term.kind === "runtime",
      )
    )
      continue;
    let invalid = false;
    for (const term of clause.head.args) {
      if (term.kind !== "integer") continue;
      try {
        normalizeInteger(term.value);
      } catch (error) {
        invalid = true;
        errors.push({
          code: "invalid-constant",
          message: error instanceof Error ? error.message : "Invalid integer",
          span: term.span,
        });
      }
    }
    if (invalid) continue;
    const key = buildFactKey(compile(clause).head as Fact);
    if (seen.has(key))
      errors.push({
        code: "duplicate-policy-fact",
        message: `Duplicate policy fact '${clause.head.name}'`,
        span: clause.span,
      });
    seen.add(key);
  }
  return errors;
}

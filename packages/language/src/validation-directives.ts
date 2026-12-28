import type { FactSourceDeclaration } from "./storage.js";
import type { BodyNode, PredicateNode, ProgramNode } from "./ast.js";
import { validateCacheableNegation } from "./cacheable-negation.js";
import type { ValidationError } from "./validate.js";

/** Overrides profile defaults: fact_only for authorization, unrestricted for general. */
export type NegationValidation = "fact_only" | "unrestricted";

/** Top-level `assume` statements are hard errors by default; they are not enforced at runtime. */
export type TopLevelAssumptionsValidation = "error" | "allow";

/** Authorization conventions are enabled by default; general retains semantic safety. */
export type ValidationProfile = "authorization" | "general";

export type ExecutionMode = "program" | "script";

type ResolutionSource = "option" | "directive" | "detected";

/** A requested host profile must agree with the file profile header. */
export type ProgramValidationOptions = {
  sources?: readonly FactSourceDeclaration[];
  mode?: ExecutionMode;
  profile?: ValidationProfile;
  negation?: NegationValidation;
  /** Mixed-arity warning override; defaults to warn for authorization and off for general. */
  strictArity?: "warn" | "off";
  /** Top-level `assume` admission; defaults to a hard error unless opted in via option or directive. */
  topLevelAssumptions?: TopLevelAssumptionsValidation;
};

/**
 * Validate file-wide directives and the selected negation profile.
 * @param program Parsed program; absent comments preserve the strict default for manual ASTs.
 * @param options Host validation settings, including an optional requested profile.
 * @returns Directive errors and any negation profile errors. Semantic safety is checked separately.
 */
export function validateProgramNegation(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
): ValidationError[] {
  const { errors, negation } = resolveValidationOptions(program, options);
  if (negation === "fact_only") errors.push(...validateCacheableNegation(program));
  return errors;
}

/**
 * Validate directives, authorization conventions, and independent negation admission.
 * @param program Complete user program, including inline tests and retained comments.
 * @param options Host validation settings. A requested profile must agree with the file header.
 * @returns Source-located errors; semantic safety is checked separately.
 */
export function validateProgramProfiles(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
): ValidationError[] {
  const { errors, profile, negation } = resolveValidationOptions(program, options);
  if (profile === "authorization") errors.push(...validateAuthorizationPredicates(program));
  if (negation === "fact_only") errors.push(...validateCacheableNegation(program));
  return errors;
}

/** Resolve the effective profile and report whether it came from the mode default. */
export function resolveProgramProfile(
  program: ProgramNode,
  profile?: ValidationProfile,
): { profile: ValidationProfile; inferred: boolean } {
  const resolved = resolveValidationOptions(program, { profile });
  return { profile: resolved.profile, inferred: resolved.profileSource === "detected" };
}

/**
 * Resolve file settings and report conflicts between an explicit profile header and host profile.
 * @param program Parsed program, including source comments.
 * @param options Host settings for validation and advisory warnings.
 * @returns Effective settings, their resolution sources, and directive errors.
 */
export function resolveValidationOptions(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
): {
  mode: ExecutionMode;
  modeSource: ResolutionSource;
  errors: ValidationError[];
  profile: ValidationProfile;
  profileSource: ResolutionSource;
  negation: NegationValidation;
  strictArity: "warn" | "off";
  topLevelAssumptions: TopLevelAssumptionsValidation;
} {
  const errors: ValidationError[] = [];
  if (
    program.profile !== undefined &&
    options.profile !== undefined &&
    program.profile !== options.profile
  ) {
    errors.push({
      code: "profile-mismatch",
      message: `File declares @profile("${program.profile}"), which conflicts with the requested '${options.profile}' profile`,
      span: program.profileSpan ?? program.span,
    });
  }
  let mode: ExecutionMode | undefined;
  let negation: NegationValidation | undefined;
  let topLevelAssumptions: TopLevelAssumptionsValidation | undefined;
  const profile = program.profile;
  let strictArity: "warn" | "off" | undefined;
  const declared = new Set<string>();
  for (const comment of program.comments ?? []) {
    const text = comment.text.trim();
    if (!/^@verdict\b/.test(text)) continue;
    const match = /^@verdict:validate\s+(.+)$/.exec(text);
    if (!match) {
      errors.push({
        code: "invalid-validation-directive",
        message:
          "Expected @verdict:validate with mode=program|script or negation=fact_only|unrestricted or strict_arity=warn|off or top_level_assumptions=error|allow",
        span: comment.span,
      });
      continue;
    }
    for (const option of match[1].split(/\s+/)) {
      const assignment = /^([a-z][a-z0-9_]*)=(\w+)$/.exec(option);
      if (
        !assignment ||
        !["mode", "negation", "strict_arity", "top_level_assumptions"].includes(assignment[1])
      ) {
        errors.push({
          code: "invalid-validation-directive",
          message: `Unknown or malformed validation option: '${option}'`,
          span: comment.span,
        });
        continue;
      }
      const [, key, value] = assignment;
      if (declared.has(key)) {
        errors.push({
          code: "duplicate-validation-directive",
          message: `Validation option '${key}' may only be declared once`,
          span: comment.span,
        });
      }
      declared.add(key);
      if (key === "mode" && (value === "program" || value === "script")) {
        mode = value;
      } else if (key === "negation" && (value === "fact_only" || value === "unrestricted")) {
        negation = value;
      } else if (key === "strict_arity" && (value === "warn" || value === "off")) {
        strictArity = value;
      } else if (key === "top_level_assumptions" && (value === "error" || value === "allow")) {
        topLevelAssumptions = value;
      } else {
        errors.push({
          code: "invalid-validation-directive",
          message: `Invalid ${key} validation value: '${value}'`,
          span: comment.span,
        });
      }
    }
  }
  const hasImperativeStatements =
    program.scalarAssignments.length ||
    program.mutations.length ||
    program.assertions.length ||
    program.queries.length ||
    program.queryBlocks.length;
  const effectiveMode =
    options.mode ?? mode ?? (program.database || !hasImperativeStatements ? "program" : "script");
  const effectiveProfile =
    profile ?? options.profile ?? (effectiveMode === "script" ? "general" : "authorization");
  return {
    mode: effectiveMode,
    modeSource:
      options.mode !== undefined ? "option" : mode !== undefined ? "directive" : "detected",
    errors,
    profile: effectiveProfile,
    profileSource:
      profile !== undefined ? "directive" : options.profile !== undefined ? "option" : "detected",
    strictArity:
      options.strictArity ?? strictArity ?? (effectiveProfile === "general" ? "off" : "warn"),
    negation:
      options.negation ??
      negation ??
      (effectiveProfile === "general" ? "unrestricted" : "fact_only"),
    topLevelAssumptions: options.topLevelAssumptions ?? topLevelAssumptions ?? "error",
  };
}

/** Enforce terminal allow/deny bodies and reserve authorize throughout user policies. */
function validateAuthorizationPredicates(program: ProgramNode): ValidationError[] {
  const errors: ValidationError[] = [];
  const checkReserved = (predicate: { name: string; span: ValidationError["span"] }): void => {
    if (predicate.name === "authorize") {
      errors.push({
        code: "reserved-authorization-predicate",
        message: "Predicate 'authorize' is reserved for system authorization",
        span: predicate.span,
      });
    }
  };
  const visitBody = (body: BodyNode): void => {
    switch (body.kind) {
      case "predicate":
        checkReserved(body);
        if (body.name === "allow" || body.name === "deny") {
          errors.push({
            code: "authorization-predicate-reference",
            message: `Terminal authorization predicate '${body.name}' cannot be referenced in a rule body; use a helper predicate`,
            span: body.span,
          });
        }
        break;
      case "and":
      case "or":
        body.operands.forEach(visitBody);
        break;
      case "not":
        visitBody(body.operand);
        break;
      case "comparison":
        break;
    }
  };
  program.factDeclarations.forEach(checkReserved);
  for (const clause of program.clauses) {
    checkReserved(clause.head);
    if (clause.body) visitBody(clause.body);
  }
  const checkQueryArity = ({ name, args, span }: PredicateNode): void => {
    if (name === "authorize" && args.length !== 3)
      errors.push({
        code: "invalid-authorization-arity",
        message: "System predicate 'authorize' requires exactly 3 arguments",
        span,
      });
  };
  for (const statement of [...program.queries, ...program.assertions])
    checkQueryArity(statement.predicate);
  for (const assertion of program.assertions) assertion.expected.forEach(checkQueryArity);
  for (const mutation of program.mutations)
    for (const predicate of [...mutation.inserts, ...mutation.deletes]) checkReserved(predicate);
  return errors;
}

import { primitiveQualifierType, reservedIdentityTypeMessage } from "@useverdict/engine";
import { parseInt64 } from "@useverdict/values";
import { compile } from "./compiler.js";
import { invariantParts } from "./invariants.js";
import type { Query } from "@useverdict/engine";
import { lex, LexError } from "./lexer.js";
import type { Token } from "./token.js";
import type {
  ProgramNode,
  DatabaseDialect,
  WhereNode,
  FactDeclarationAnnotation,
  ProgramQueryNode,
  FactDeclarationNode,
  FactDeclarationType,
  ClauseNode,
  TestBlockNode,
  VerifyBlockNode,
  VerifyStatement,
  ProgramAssertionNode,
  ProgramMutationNode,
  QueryBlockNode,
  PredicateNode,
  BodyNode,
  NotNode,
  ComparisonNode,
  ComparisonOperator,
  TermNode,
  ConstantNode,
  IdentityNode,
  VariableNode,
  QualifiedVariableNode,
} from "./ast.js";
import type { Span } from "./span.js";

export class ParseError extends Error {
  constructor(
    message: string,
    public readonly position: number,
  ) {
    super(message);
    this.name = "ParseError";
  }
}

export type ParseResult = { ok: true; clause: ClauseNode } | { ok: false; error: ParseError };

export type ProgramParseResult =
  | { ok: true; program: ProgramNode }
  | { ok: false; error: ParseError };

/**
 * Parse rules, declarations, imperative statements, and inline tests into a shared AST.
 */
export function parseProgram(
  source: string,
  options?: { skipVerification?: boolean; programSyntax?: boolean },
): ProgramParseResult {
  const comments: { text: string; span: Span }[] = [];
  try {
    const tokens = lex(source, comments, options?.programSyntax);
    const cursor = new Cursor(tokens, source);
    return {
      ok: true,
      program: parseScope(cursor, "root", comments, options?.skipVerification),
    };
  } catch (error) {
    if (error instanceof ParseError) return { ok: false, error };
    if (error instanceof LexError)
      return { ok: false, error: new ParseError(error.message, error.position) };
    throw error;
  }
}

/**
 * Parse the statements in one source scope.
 * @param cursor Source tokens positioned at the first scope statement.
 * @param scopeKind Root or child scope; query scopes prohibit mutations and nested blocks.
 * @param comments File comments used for validation directives.
 * @returns Local declarations, imperative statements, and test scopes with source positions.
 */
function parseScope(
  cursor: Cursor,
  scopeKind: "root" | "test" | "query",
  comments: { text: string; span: Span }[] = [],
  skipVerification = false,
): ProgramNode {
  const scalarDefinitions: ProgramNode["scalarDefinitions"] = [];
  const scalarAssignments: ProgramNode["scalarAssignments"] = [];
  const clauses: ClauseNode[] = [];
  const factDeclarations: FactDeclarationNode[] = [];
  const queries: ProgramQueryNode[] = [];
  const queryBlocks: QueryBlockNode[] = [];
  const assertions: ProgramAssertionNode[] = [];
  const mutations: ProgramMutationNode[] = [];
  const tests: TestBlockNode[] = [];
  const verifications: VerifyBlockNode[] = [];
  const assumptions: VerifyStatement[] = [];
  let database: DatabaseDialect | undefined;
  let profile: ProgramNode["profile"];
  let profileSpan: Span | undefined;
  const labels = new Set<string>();
  const start = cursor.peek().span.start;
  const scopes: string[][] = [];
  while (
    cursor.peek().kind !== "EOF" &&
    !(scopeKind !== "root" && !scopes.length && cursor.peek().kind === "RBRACE")
  ) {
    const statementStart = cursor.peek().span.start;
    const label = statementLabel(cursor, labels);
    const labeled = label ? { label } : {};
    if (label && cursor.peek().kind === "DIRECTIVE")
      throw new ParseError("Labels must follow directives", statementStart);
    if (cursor.peek().text === "@data_invariant") {
      if (scopeKind !== "root" || scopes.length)
        throw new ParseError("Data invariants require root scope", statementStart);
      cursor.advance();
      let rationale: string | undefined;
      if (cursor.peek().kind === "LPAREN") {
        cursor.advance();
        rationale = parseStringConstant(cursor).value;
        cursor.expect("RPAREN");
      }
      const invariantLabel = statementLabel(cursor, labels);
      if (cursor.peek().text !== "assume")
        throw new ParseError("Expected assume", cursor.peek().span.start);
      const statement = parseVerifyStatement(cursor, true);
      try {
        invariantParts(statement);
      } catch (error) {
        throw new ParseError(
          error instanceof Error ? error.message : String(error),
          statementStart,
        );
      }
      assumptions.push({
        ...statement,
        ...(invariantLabel && { label: invariantLabel }),
        dataInvariant: {
          id: invariantLabel ?? "#assume_" + (assumptions.length + 1),
          ...(rationale && { rationale }),
        },
        span: { start: statementStart, end: statement.span.end },
      });
      continue;
    }
    if (
      skipVerification &&
      !scopes.length &&
      ["verify", "test"].includes(cursor.peek().text) &&
      cursor.peekAt(1)?.kind === "STRING"
    ) {
      cursor.advance();
      cursor.advance();
      cursor.expect("LBRACE");
      let nesting = 1;
      while (nesting) {
        const token = cursor.advance();
        if (token.kind === "EOF") throw new ParseError("Unclosed block", token.span.start);
        if (token.kind === "LBRACE") nesting++;
        if (token.kind === "RBRACE") nesting--;
      }
      continue;
    }
    if (cursor.peek().text === "@tag") {
      scopes.push(tagHeader(cursor));
      continue;
    }
    if (scopes.length && cursor.peek().kind === "RBRACE") {
      scopes.pop();
      cursor.advance();
      if (cursor.peek().kind === "SEMICOLON") cursor.advance();
      continue;
    }
    if (
      scopes.length &&
      ["test", "verify", "assume", "query", "commit", "assert", "let"].includes(
        cursor.peek().text,
      ) &&
      !["LPAREN", "COLON"].includes(cursor.peekAt(1)?.kind ?? "")
    )
      throw new ParseError("Unexpected statement in tag block", cursor.peek().span.start);
    if (cursor.peek().kind === "DIRECTIVE") {
      const annotations: FactDeclarationAnnotation[] = [];
      while (
        cursor.peek().kind === "DIRECTIVE" &&
        !["@tag", "@data_invariant"].includes(cursor.peek().text)
      ) {
        const directive = cursor.advance();
        if (directive.text === "@database" || directive.text === "@profile") {
          const isDatabase = directive.text === "@database";
          if (scopes.length || scopeKind !== "root" || (isDatabase ? database : profile))
            throw new ParseError(
              `${directive.text} must appear at most once at root scope`,
              directive.span.start,
            );
          if (annotations.length)
            throw new ParseError(
              `${directive.text} cannot appear between an annotation and its declaration`,
              directive.span.start,
            );
          cursor.expect("LPAREN");
          const value = JSON.parse(cursor.expect("STRING").text);
          const end = cursor.expect("RPAREN").span.end;
          if (isDatabase) {
            if (value !== "sqlite" && value !== "postgres")
              throw new ParseError("Unknown database dialect", directive.span.start);
            database = value;
          } else {
            if (value !== "authorization" && value !== "general")
              throw new ParseError("Unknown validation profile", directive.span.start);
            profile = value;
            profileSpan = { start: directive.span.start, end };
          }
          if (cursor.peek().kind === "SEMICOLON") cursor.advance();
        } else if (directive.text === "@context") {
          annotations.push({ kind: "context", span: directive.span });
        } else if (directive.text === "@table") {
          cursor.expect("LPAREN");
          const table = JSON.parse(cursor.expect("STRING").text);
          const columns = [];
          while (cursor.peek().kind === "COMMA") {
            cursor.advance();
            const name =
              cursor.peek().kind === "STRING" ? cursor.advance() : cursor.expect("IDENT");
            const column = name.kind === "STRING" ? JSON.parse(name.text) : name.text;
            cursor.expect("COLON");
            const physicalType = JSON.parse(cursor.expect("STRING").text);
            columns.push({ column, physicalType, span: name.span });
          }
          const end = cursor.expect("RPAREN").span.end;
          annotations.push({
            kind: "table",
            table,
            columns,
            span: { start: directive.span.start, end },
          });
        } else if (directive.text === "@where" || directive.text === "@primary_key") {
          const table = annotations.at(-1);
          if (table?.kind !== "table" || annotations.some((a) => a.kind === "context"))
            throw new ParseError(
              `${directive.text} must follow @table and precede declare`,
              directive.span.start,
            );
          cursor.expect("LPAREN");
          if (directive.text === "@where") {
            if (table.where) throw new ParseError("Duplicate @where", directive.span.start);
            table.where = parseWhere(cursor);
          } else {
            if (table.primaryKey !== undefined)
              throw new ParseError("Duplicate @primary_key", directive.span.start);
            const token = cursor.expect("STRING");
            const key = JSON.parse(token.text);
            if (!skipVerification && !table.columns.some(({ column }) => column === key))
              throw new ParseError(
                "@primary_key must name a column declared in @table",
                token.span.start,
              );
            table.primaryKey = key;
          }
          cursor.expect("RPAREN");
          if (
            cursor.peek().text !== "declare" &&
            cursor.peekAt(1)?.kind !== "COLON" &&
            !["@primary_key", "@where"].includes(cursor.peek().text)
          )
            throw new ParseError(
              `Expected declare after ${directive.text}`,
              cursor.peek().span.start,
            );
        } else throw new ParseError(`Unknown directive ${directive.text}`, directive.span.start);
      }
      if (annotations.length) {
        const declarationLabel = statementLabel(cursor, labels);
        if (cursor.peek().text !== "declare")
          throw new ParseError(
            "invalid-directive-target: expected fact declaration",
            cursor.peek().span.start,
          );
        const declaration = parseFactDeclaration(cursor);
        factDeclarations.push({
          ...declaration,
          annotations,
          ...(declarationLabel && { label: declarationLabel }),
        });
      }
      continue;
    }
    const keyword = cursor.peek().text;
    if (cursor.peekAt(1)?.kind === "RUNTIME" && ["declare", "const", "let"].includes(keyword)) {
      const start = cursor.advance().span.start;
      const name = cursor.expect("RUNTIME").text.slice(1);
      if (scopeKind === "query" && keyword !== "let")
        throw new ParseError("Scalar definitions are not allowed in query blocks", start);
      if (keyword === "declare") {
        cursor.expect("COLON");
        const type = cursor.advance();
        if (
          type.kind !== "TYPE_NAME" &&
          type.text !== "timestamptz" &&
          !primitiveQualifierType(type.text)
        )
          throw new ParseError("Expected a scalar type", type.span.start);
        const end = cursor.expect("SEMICOLON").span.end;
        scalarDefinitions.push({
          ...labeled,
          kind: "declare",
          name,
          type: type.text,
          span: { start, end },
        });
      } else {
        cursor.expect("EQ");
        const value = parseTerm(cursor);
        if (
          value.kind !== "identity" &&
          value.kind !== "integer" &&
          value.kind !== "string" &&
          value.kind !== "boolean"
        )
          throw new ParseError("Expected a ground scalar literal", value.span.start);
        const end = cursor.expect("SEMICOLON").span.end;
        if (keyword === "const")
          scalarDefinitions.push({ ...labeled, kind: "const", name, value, span: { start, end } });
        else scalarAssignments.push({ ...labeled, name, value, span: { start, end } });
      }
      continue;
    }
    if (keyword === "declare" && cursor.peekAt(1)?.kind === "IDENT") {
      factDeclarations.push({ ...parseFactDeclaration(cursor), ...labeled });
      continue;
    }
    if (keyword === "assume" && cursor.peekAt(1)?.kind !== "COLON") {
      const statement = cursor.tryAssumption();
      if (statement) {
        if (scopeKind !== "root")
          throw new ParseError("Assumptions must be top-level", statement.span.start);
        assumptions.push({ ...statement, ...labeled });
        continue;
      }
    }
    if (cursor.peek().text === "verify" && cursor.peekAt(1)?.kind === "STRING") {
      if (scopeKind !== "root")
        throw new ParseError("Verify blocks must be top-level", cursor.peek().span.start);
      verifications.push({ ...parseVerify(cursor), ...labeled });
      continue;
    }
    if (cursor.peek().text === "test" && cursor.peekAt(1)?.kind === "STRING") {
      if (scopeKind !== "root")
        throw new ParseError("Nested tests are not supported", cursor.peek().span.start);
      tests.push({ ...parseTestBlock(cursor), ...labeled });
      continue;
    }
    if (
      (cursor.peek().text === "commit" && cursor.peekAt(1)?.kind === "LBRACE") ||
      isDeleteStatement(cursor)
    ) {
      if (scopeKind === "query")
        throw new ParseError(
          "Mutations are not allowed in read-only query blocks",
          cursor.peek().span.start,
        );
      mutations.push({ ...parseMutation(cursor, scopes.flat()), ...labeled });
      continue;
    }
    if (
      cursor.peek().text === "assert" &&
      cursor.peekAt(1)?.kind !== "LPAREN" &&
      cursor.peekAt(1)?.kind !== "COLON"
    ) {
      assertions.push({ ...parseAssertion(cursor), ...labeled });
      continue;
    }
    if (cursor.peek().text === "query" && cursor.peekAt(1)?.kind === "LBRACE") {
      if (scopeKind === "query")
        throw new ParseError("Nested query blocks are not supported", statementStart);
      cursor.advance();
      cursor.expect("LBRACE");
      const scope = parseScope(cursor, "query", comments);
      let end = cursor.expect("RBRACE").span.end;
      if (cursor.peek().kind === "SEMICOLON") end = cursor.advance().span.end;
      queryBlocks.push({ kind: "query-block", label, scope, span: { start: statementStart, end } });
      continue;
    }
    if (
      cursor.peek().kind === "IDENT" &&
      cursor.peekAt(1)?.kind !== "LPAREN" &&
      cursor.peekAt(1)?.kind !== "COLON"
    )
      throw new ParseError(
        `Unsupported construct '${cursor.peek().text}'`,
        cursor.peek().span.start,
      );
    cursor.queryMode = true;
    cursor.programQuery = true;
    cursor.projection = [];
    cursor.usedQueryWildcard = false;
    const head = parsePredicate(cursor);
    cursor.queryMode = false;
    cursor.programQuery = false;
    if (cursor.peek().kind === "QUESTION") {
      if (scopes.length)
        throw new ParseError("Queries are not allowed inside tag blocks", statementStart);
      const end = cursor.advance().span.end;
      queries.push({
        kind: "query",
        predicate: head,
        projection: [...new Set(cursor.projection)],
        ...(label === undefined ? {} : { label }),
        span: { start: statementStart, end },
      });
    } else {
      if (cursor.projection.length || cursor.usedQueryWildcard)
        throw new ParseError(
          "Demand markers and star wildcards require a query statement",
          statementStart,
        );
      let body: BodyNode | undefined;
      if (cursor.peek().kind === "IF") {
        cursor.advance();
        body = parseBody(cursor);
      }
      const tags = readTags(cursor, scopes.flat());
      clauses.push({
        ...tags,
        kind: "clause",
        label,
        head,
        body,
        span: { start: statementStart, end: body?.span.end ?? head.span.end },
      });
    }
    if (cursor.peek().kind === "SEMICOLON") cursor.advance();
  }
  if (scopes.length) throw new ParseError("Unclosed tag block", cursor.peek().span.start);
  return {
    kind: "program",
    ...(database ? { database } : {}),
    ...(profile ? { profile, profileSpan } : {}),
    scalarDefinitions,
    scalarAssignments,
    clauses,
    factDeclarations,
    queries,
    queryBlocks,
    assertions,
    mutations,
    tests,
    ...(assumptions.length ? { assumptions } : {}),
    ...(verifications.length ? { verifications } : {}),
    comments,
    span: { start, end: cursor.peek().span.start },
  };
}

/** Register labels before dispatch, including blocks skipped by policy loading. */
function statementLabel(cursor: Cursor, labels: Set<string>): string | undefined {
  if (!isLabelStart(cursor, 0) || cursor.peekAt(1)?.kind !== "COLON") return;
  const token = cursor.advance();
  cursor.advance();
  if (labels.has(token.text))
    throw new ParseError("Duplicate scope label '" + token.text + "'", token.span.start);
  labels.add(token.text);
  return token.text;
}

/** Distinguish a structural deletion from a predicate or label named delete. */
function isDeleteStatement(cursor: Cursor): boolean {
  return (
    cursor.peek().text === "delete" &&
    (cursor.peekAt(1)?.kind === "TAG" ||
      (cursor.peekAt(1)?.kind === "IDENT" && cursor.peekAt(2)?.kind === "LPAREN"))
  );
}

/** Decode quoted values before comparing tag ownership. */
function tag(cursor: Cursor): string {
  const text = cursor.expect("TAG").text.slice(1);
  const quote = text.indexOf('"');
  if (quote < 0) return text;
  const value = JSON.parse(text.slice(quote));
  if (!value) throw new ParseError("Empty tag value", cursor.peek().span.start);
  return text.slice(0, quote) + value;
}

function tagHeader(cursor: Cursor): string[] {
  cursor.advance();
  cursor.expect("LPAREN");
  const tags = [tag(cursor)];
  while (cursor.peek().kind === "COMMA") {
    cursor.advance();
    tags.push(tag(cursor));
  }
  cursor.expect("RPAREN");
  cursor.expect("LBRACE");
  return tags;
}

function readTags(cursor: Cursor, inherited: string[], single = false) {
  const tags = new Set(inherited);
  while (cursor.peek().kind === "TAG") {
    const start = cursor.peek().span.start;
    if (single && tags.size) throw new ParseError("Delete accepts at most one tag", start);
    const value = tag(cursor);
    tags.add(value);
  }
  const order = (key: string) => key.replace(":", "\0");
  return tags.size
    ? { tags: [...tags].sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0)) }
    : {};
}

/** Flatten nested tag scopes while keeping the commit atomic. */
function parseMutation(cursor: Cursor, inherited: string[]): ProgramMutationNode {
  const token = cursor.advance();
  const kind = token.text as "commit" | "delete";
  const inserts: ProgramMutationNode["inserts"] = [];
  const deletes: ProgramMutationNode["deletes"] = [];
  const scopes = [inherited];
  const labels = new Set<string>();
  if (kind === "commit") cursor.expect("LBRACE");
  let end = token.span.end;
  while (scopes.length) {
    if (cursor.peek().text === "@tag") {
      scopes.push(tagHeader(cursor));
      continue;
    }
    if (cursor.peek().kind === "RBRACE" && kind === "commit") {
      end = cursor.advance().span.end;
      scopes.pop();
    } else {
      const label = kind === "commit" ? statementLabel(cursor, labels) : undefined;
      const deleting = kind === "delete" || isDeleteStatement(cursor);
      if (deleting && kind === "commit") cursor.advance();
      const start = cursor.peek().span.start;
      if (
        !(deleting && cursor.peek().kind === "TAG") &&
        (cursor.peek().kind !== "IDENT" || cursor.peekAt(1)?.kind !== "LPAREN")
      )
        throw new ParseError(
          "Only ground fact insertions and deletions are allowed in commit blocks",
          start,
        );
      const pattern: PredicateNode =
        deleting && cursor.peek().kind === "TAG"
          ? { kind: "predicate", name: "", args: [], span: cursor.peek().span }
          : parsePredicate(cursor);
      const metadata = readTags(cursor, deleting ? [] : scopes.flat(), deleting);
      const item = { ...pattern, ...metadata, ...(label && { label }) };
      if (deleting) deletes.push(item);
      else inserts.push(item);
      end = cursor.peek().span.start;
      if (kind === "delete") break;
      if (!["RBRACE", "IDENT", "SEMICOLON", "DIRECTIVE"].includes(cursor.peek().kind))
        throw new ParseError(
          "Only ground fact insertions and deletions are allowed in commit blocks",
          start,
        );
    }
    if (cursor.peek().kind === "SEMICOLON") end = cursor.advance().span.end;
  }
  if (cursor.peek().kind === "SEMICOLON") end = cursor.advance().span.end;
  return { kind, inserts, deletes, span: { start: token.span.start, end } };
}

/**
 * Parse an assertion's full predicate query and optional expected set.
 * @param cursor Source tokens positioned at the assertion keyword.
 * @returns The comparison and source span; semantic validation requires ground expected terms.
 */
function parseAssertion(cursor: Cursor): ProgramAssertionNode {
  const start = cursor.advance().span.start;
  const negated = cursor.peek().kind === "NOT";
  if (negated) cursor.advance();
  cursor.queryMode = true;
  cursor.programQuery = true;
  cursor.projection = [];
  const predicate = parsePredicate(cursor);
  cursor.queryMode = false;
  cursor.programQuery = false;
  let end = predicate.span.end;
  if (cursor.peek().kind === "QUESTION") end = cursor.advance().span.end;
  let comparison: ProgramAssertionNode["comparison"] = "nonempty";
  const expected: PredicateNode[] = [];
  if (cursor.peek().kind === "IDENT" && ["equals", "contains"].includes(cursor.peek().text)) {
    comparison = cursor.advance().text as "equals" | "contains";
    cursor.expect("LBRACE");
    while (cursor.peek().kind !== "RBRACE") {
      expected.push(parsePredicate(cursor));
      if (cursor.peek().kind !== "COMMA") break;
      cursor.advance();
    }
    end = cursor.expect("RBRACE").span.end;
  }
  if (cursor.peek().kind === "SEMICOLON") end = cursor.advance().span.end;
  return { kind: "assertion", predicate, comparison, negated, expected, span: { start, end } };
}

function parseFactDeclaration(cursor: Cursor): FactDeclarationNode {
  const start = cursor.advance().span.start;
  const name = parsePredicateName(cursor).text;
  cursor.expect("LPAREN");
  const types: FactDeclarationType[] = [];
  while (cursor.peek().kind !== "RPAREN") {
    if (types.length) cursor.expect("COMMA");
    types.push(parseFactDeclarationArgument(cursor));
  }
  const end = cursor.expect("RPAREN").span.end;
  if (cursor.peek().kind === "SEMICOLON") cursor.advance();
  return { kind: "fact-declaration", name, types, span: { start, end } };
}

/** Parse a declaration constraint, retaining optional documentation labels and exact values. */
function parseFactDeclarationArgument(cursor: Cursor): FactDeclarationType {
  const token = cursor.peek();
  if (token.kind === "TYPE_NAME" && cursor.peekAt(1)?.kind === "COLON") {
    const term = parseIdentity(cursor);
    return { kind: "literal", term, span: term.span };
  }
  if (["STRING", "INTEGER", "TRUE", "FALSE"].includes(token.kind)) {
    const term = parseTerm(cursor) as ConstantNode;
    return { kind: "literal", term, span: term.span };
  }
  const reserved = reservedIdentityTypeMessage(token.text);
  if (reserved && !primitiveQualifierType(token.text))
    throw new ParseError(reserved, token.span.start);
  cursor.advance();
  if (token.kind === "TYPE_NAME") return { kind: "identity", name: token.text, span: token.span };
  if (token.kind === "STAR" || token.kind === "UNDERSCORE")
    return { kind: "any", span: token.span };
  if (token.kind === "IDENT") {
    if (cursor.peek().kind === "COLON") {
      cursor.advance();
      const constraint = parseFactDeclarationArgument(cursor);
      if (constraint.kind === "literal" || constraint.variableName !== undefined)
        throw new ParseError(
          "Expected a type constraint or wildcard after declaration label",
          constraint.span.start,
        );
      return {
        ...constraint,
        variableName: token.text,
        span: { start: token.span.start, end: constraint.span.end },
      };
    }
    if (["int", "string", "boolean", "timestamptz", "primitive"].includes(token.text))
      return {
        kind: token.text as "int" | "string" | "boolean" | "timestamptz" | "primitive",
        span: token.span,
      };
    return { kind: "any", variableName: token.text, span: token.span };
  }
  throw new ParseError(
    "Expected a declaration value, type, variable, or wildcard",
    token.span.start,
  );
}

function parseVerify(cursor: Cursor): VerifyBlockNode {
  const start = cursor.advance().span.start;
  const name = parseStringConstant(cursor).value;
  cursor.expect("LBRACE");
  const statements: VerifyBlockNode["statements"] = [];
  const labels = new Set<string>();
  while (cursor.peek().kind !== "RBRACE") {
    const label = statementLabel(cursor, labels);
    statements.push({ ...parseVerifyStatement(cursor), ...(label && { label }) });
  }
  const end = cursor.expect("RBRACE").span.end;
  return { kind: "verify-block", name, statements, span: { start, end } };
}

function parseVerifyStatement(cursor: Cursor, invariant = false): VerifyStatement {
  const keyword = cursor.advance();
  if (keyword.text !== "assert" && keyword.text !== "assume")
    throw new ParseError("Expected assert or assume", keyword.span.start);
  // Assumptions take the full body grammar — `assume p(a) and q(a);` and
  // `assume a = b if ...;` both parse — matching the tree-sitter `body` field;
  // assertions stay limited to one predicate or its negation.
  let negative = false;
  if (invariant)
    while (cursor.peek().kind === "NOT") {
      cursor.advance();
      negative = !negative;
    }
  let constraint = keyword.text === "assume" ? parseBody(cursor) : parseNotExpr(cursor);
  if (negative) constraint = { kind: "not", operand: constraint, span: constraint.span };
  if (
    keyword.text === "assert" &&
    constraint.kind !== "predicate" &&
    !(constraint.kind === "not" && constraint.operand.kind === "predicate")
  )
    throw new ParseError("Expected assertion predicate", constraint.span.start);
  let body: BodyNode | undefined;
  if (cursor.peek().kind === "IF") {
    cursor.advance();
    body = parseBody(cursor);
  }
  const end =
    !invariant && cursor.peek().kind !== "SEMICOLON"
      ? cursor.peekAt(-1)!.span.end
      : cursor.expect("SEMICOLON").span.end;
  return {
    kind: keyword.text,
    constraint,
    body,
    span: { start: keyword.span.start, end },
  };
}

/**
 * Parse a test using the ordinary scope grammar without permitting nested tests.
 * @param cursor Source tokens positioned at the test keyword.
 * @returns A named local scope whose span includes the enclosing test block.
 */
function parseTestBlock(cursor: Cursor): TestBlockNode {
  const start = cursor.advance().span.start;
  const name = parseStringConstant(cursor).value;
  cursor.expect("LBRACE");
  const scope = parseScope(cursor, "test");
  if (cursor.peek().kind === "EOF")
    throw new ParseError("Unterminated test block", cursor.peek().span.start);
  const end = cursor.expect("RBRACE").span.end;
  return { kind: "test-block", name, scope, span: { start, end } };
}

/**
 * Parse one declarative clause from source text.
 *
 * Grammar:
 *   Clause       ← (Label ':')? Predicate ('if' Body)? ';'?
 *   Label        ← ident-or-label-name
 *   Body         ← OrExpr
 *   OrExpr       ← AndExpr ('or' AndExpr)*
 *   AndExpr      ← NotExpr ('and' NotExpr)*
 *   NotExpr      ← 'not' NotExpr | Atom
 *   Atom         ← '(' Body ')' | Predicate | Comparison
 *   Comparison   ← Term CompOp Term
 *   CompOp       ← '=' | '!=' | '<' | '<=' | '>' | '>='
 *   Predicate    ← IDENT '(' ArgList? ')'
 *   ArgList      ← PredicateArg (',' PredicateArg)*
 *   PredicateArg ← QualifiedVariable | Term
 *   QualifiedVariable ← IDENT ':' (TYPE_NAME | 'int' | 'string' | 'boolean')
 *   Term         ← Identity | Variable | Constant
 */
/** Parse one query predicate, retaining variable names and qualifiers. */
export function parseQuery(source: string, options: { runtimeTerms?: boolean } = {}): Query {
  const cursor = new Cursor(lex(source), source, true);
  const head = parsePredicate(cursor);
  if (cursor.peek().kind === "SEMICOLON") cursor.advance();
  cursor.expectEOF();
  const query = compile({
    kind: "clause",
    head,
    label: undefined,
    body: undefined,
    span: head.span,
  }).head;
  if (query.terms.length < 1 || query.terms.length > 3)
    throw new ParseError("Queries require one to three terms", head.span.start);
  if (!options.runtimeTerms && query.terms.some((term) => term.kind === "runtime"))
    throw new ParseError("Runtime constants belong in program rules", head.span.start);
  return query;
}

export function parse(source: string): ParseResult {
  const tokens = lex(source);
  const cursor = new Cursor(tokens, source);
  try {
    const clause = parseClause(cursor);
    cursor.expectEOF();
    return { ok: true, clause };
  } catch (e) {
    if (e instanceof ParseError) return { ok: false, error: e };
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Clause
// ---------------------------------------------------------------------------

function parseClause(cursor: Cursor): ClauseNode {
  const start = cursor.peek().span.start;

  // Detect a label: IDENT/label-name followed by COLON then IDENT (predicate head).
  // We look two tokens ahead: if token[0] looks like a label name and token[1] is COLON,
  // consume them as the label before parsing the head.
  let label: string | undefined;
  if (isLabelStart(cursor, 0) && cursor.peekAt(1)?.kind === "COLON") {
    label = cursor.advance().text;
    cursor.expect("COLON");
  }

  const head = parsePredicate(cursor);

  let body: BodyNode | undefined;
  if (cursor.peek().kind === "IF") {
    cursor.advance(); // consume 'if'
    body = parseBody(cursor);
  }

  const tags = readTags(cursor, []);
  // Optional semicolon — consumed here so both parse() and parseProgram() benefit.
  if (cursor.peek().kind === "SEMICOLON") cursor.advance();

  const end = body ? body.span.end : head.span.end;
  return { kind: "clause", ...tags, label, head, body, span: { start, end } };
}

/**
 * A label uses a predicate-style identifier followed by a colon before the rule head.
 */
function isLabelStart(cursor: Cursor, offset: number): boolean {
  const token = cursor.peekAt(offset);
  return token?.kind === "IDENT" && !token.text.startsWith("_");
}

// ---------------------------------------------------------------------------
// Body (boolean expression)
// ---------------------------------------------------------------------------

/**
 * Parse a rule body: the full boolean expression that follows `if`.
 * Entry point for the precedence hierarchy: or → and → not → atom.
 */
function parseBody(cursor: Cursor): BodyNode {
  return parseOrExpr(cursor);
}

/**
 * Parse an or-expression: one or more and-expressions joined by `or`.
 * Returns the single operand directly if there is no `or` — avoids
 * wrapping a plain predicate or not-expression in a one-element OrNode.
 */
function parseOrExpr(cursor: Cursor): BodyNode {
  const first = parseAndExpr(cursor);
  if (cursor.peek().kind !== "OR") return first;

  const operands: BodyNode[] = [first];
  while (cursor.peek().kind === "OR") {
    cursor.advance(); // consume 'or'
    operands.push(parseAndExpr(cursor));
  }
  return {
    kind: "or",
    operands,
    span: { start: first.span.start, end: operands[operands.length - 1].span.end },
  };
}

/**
 * Parse an and-expression: one or more not-expressions joined by `and`.
 * Returns the single operand directly if there is no `and`.
 */
function parseAndExpr(cursor: Cursor): BodyNode {
  const first = parseNotExpr(cursor);
  if (cursor.peek().kind !== "AND") return first;

  const operands: BodyNode[] = [first];
  while (cursor.peek().kind === "AND") {
    cursor.advance(); // consume 'and'
    operands.push(parseNotExpr(cursor));
  }
  return {
    kind: "and",
    operands,
    span: { start: first.span.start, end: operands[operands.length - 1].span.end },
  };
}

/**
 * Parse a not-expression: an optional `not` prefix followed by another
 * not-expression (right-recursive, so `not not p(x)` is valid), or an atom.
 */
function parseNotExpr(cursor: Cursor): BodyNode {
  if (cursor.peek().kind !== "NOT") return parseAtom(cursor);

  const notToken = cursor.advance(); // consume 'not'
  const operand = parseNotExpr(cursor);
  return {
    kind: "not",
    operand,
    span: { start: notToken.span.start, end: operand.span.end },
  } satisfies NotNode;
}

/**
 * Parse an atom: a parenthesised sub-expression, a predicate call, or an
 * infix comparison.
 *
 * Dispatch order:
 * 1. LPAREN — consume it, recurse into parseBody, then expect RPAREN.
 *    Parentheses are transparent: no AST node is added; they purely control
 *    grouping and operator precedence.
 * 2. IDENT followed by LPAREN — a predicate call `name(...)`.
 * 3. Anything else — start of a comparison expression.
 */
function parseAtom(cursor: Cursor): BodyNode {
  if (cursor.peek().kind === "LPAREN") {
    cursor.advance(); // consume '('
    const inner = parseBody(cursor);
    cursor.expect("RPAREN");
    return inner;
  }
  if (cursor.peek().kind === "IDENT" && cursor.peekAt(1)?.kind === "LPAREN") {
    return parsePredicate(cursor, true);
  }
  return parseComparison(cursor);
}

/**
 * Parse an infix comparison: Term CompOp Term.
 * The left-hand term may be any term kind (variable, constant, identity).
 * Qualified variables are not valid in comparison position — qualifiers are
 * predicate-argument syntax only, so identity syntax (TypeName:value) serves
 * as the typed-entity literal on either side of a comparison.
 */
function parseComparison(cursor: Cursor): ComparisonNode {
  const left = parseTerm(cursor, true);
  const opToken = cursor.peek();
  const operator = COMPARISON_OPERATORS[opToken.kind];
  if (!operator) {
    const hint = left.kind === "variable" ? `; for a predicate call write '${left.name}(...)'` : "";
    throw new ParseError(
      `Expected a comparison operator (=, !=, <, <=, >, >=) after this term${hint}, got '${opToken.text || "end of input"}'`,
      opToken.span.start,
    );
  }
  cursor.advance(); // consume the operator
  const right = parseTerm(cursor, true);
  return {
    kind: "comparison",
    operator,
    left,
    right,
    span: { start: left.span.start, end: right.span.end },
  } satisfies ComparisonNode;
}

/** Maps token kinds to their ComparisonOperator names. */
const COMPARISON_OPERATORS: Partial<Record<Token["kind"], ComparisonOperator>> = {
  EQ: "eq",
  NEQ: "neq",
  LT: "lt",
  LTE: "lte",
  GT: "gt",
  GTE: "gte",
};

// ---------------------------------------------------------------------------
// Predicate
// ---------------------------------------------------------------------------

function parsePredicate(cursor: Cursor, inRuleBody = false): PredicateNode {
  const nameToken = parsePredicateName(cursor);
  cursor.expect("LPAREN");

  const args: TermNode[] = [];
  if (cursor.peek().kind !== "RPAREN") {
    args.push(parsePredicateArg(cursor, inRuleBody));
    while (cursor.peek().kind === "COMMA") {
      cursor.advance(); // consume ','
      args.push(parsePredicateArg(cursor, inRuleBody));
    }
  }

  const rParen = cursor.expect("RPAREN");
  const span: Span = { start: nameToken.span.start, end: rParen.span.end };
  return { kind: "predicate", name: nameToken.text, args, span };
}

/** Predicate identifiers retain their letter-starting syntax. */
function parsePredicateName(cursor: Cursor): Token {
  const token = cursor.expect("IDENT");
  if (token.text.startsWith("_"))
    throw new ParseError("Predicate names cannot begin with an underscore", token.span.start);
  return token;
}

/**
 * Parse a predicate argument: any term, plus variables qualified by identity or primitive types.
 * Qualified variables are only valid in predicate argument position — not in
 * comparisons or other term contexts where any value may appear.
 */
function parsePredicateArg(cursor: Cursor, inRuleBody = false): TermNode {
  const argument = cursor.peek();
  const argumentKind = argument.kind;
  let term: TermNode;
  if (cursor.queryMode && argumentKind === "QUESTION") {
    cursor.advance();
    if (cursor.programQuery && cursor.peek().kind !== "IDENT")
      throw new ParseError(
        "Demand markers require a named variable, not an anonymous position",
        cursor.peek().span.start,
      );
    term = parseVariable(cursor);
    if (cursor.programQuery) cursor.projection.push(term.name);
  } else if (argumentKind === "UNDERSCORE" || (argumentKind === "STAR" && cursor.queryMode)) {
    const token = cursor.advance();
    if (argumentKind === "STAR") cursor.usedQueryWildcard = true;
    // Each wildcard has a private binding.
    term = {
      kind: "variable",
      name: `#${cursor.anonymous++}`,
      span: token.span,
    };
  } else term = parseTerm(cursor, inRuleBody);

  // A colon after a variable introduces an identity or primitive qualifier.
  if (term.kind === "variable" && cursor.peek().kind === "COLON") {
    const nextNext = cursor.peekAt(1);
    if (cursor.queryMode && nextNext?.kind === "STAR") {
      cursor.usedQueryWildcard = true;
      cursor.advance();
      cursor.advance();
      return term;
    }
    const primitive =
      nextNext && (nextNext.text === "timestamptz" || primitiveQualifierType(nextNext.text));
    const reserved = nextNext && reservedIdentityTypeMessage(nextNext.text);
    if (reserved && !primitive) throw new ParseError(reserved, nextNext!.span.start);
    if (nextNext?.kind !== "TYPE_NAME" && !(nextNext?.kind === "IDENT" && primitive)) {
      throw new ParseError(
        `Expected an identity type (CamelCase), int, string, or boolean after '${argument.text}:', got '${nextNext?.text ?? "end of input"}'`,
        nextNext?.span.start ?? cursor.peek().span.start,
      );
    }
    cursor.advance(); // consume ':'
    const typeToken = cursor.advance();
    return {
      kind: "qualified-variable",
      variable: term,
      qualifier: typeToken.text,
      span: { start: term.span.start, end: typeToken.span.end },
    } satisfies QualifiedVariableNode;
  }

  return term;
}

// ---------------------------------------------------------------------------
// Terms
// ---------------------------------------------------------------------------

function parseWhere(cursor: Cursor, precedence = 0): WhereNode {
  let left: WhereNode;
  if (cursor.peek().kind === "LPAREN") {
    cursor.advance();
    left = parseWhere(cursor);
    cursor.expect("RPAREN");
  } else {
    const token = cursor.peek().kind === "STRING" ? cursor.advance() : cursor.expect("IDENT");
    const column = token.kind === "STRING" ? JSON.parse(token.text) : token.text;
    const operator = cursor.advance();
    if (!["EQEQ", "NEQ", "LT", "LTE", "GT", "GTE"].includes(operator.kind))
      throw new ParseError("Expected == or != in @where", operator.span.start);
    let value: TermNode | null = null;
    if (cursor.peek().text === "null") cursor.advance();
    else value = parseTerm(cursor);
    if (
      value &&
      value.kind !== "runtime" &&
      value.kind !== "string" &&
      value.kind !== "integer" &&
      value.kind !== "boolean"
    )
      throw new ParseError(
        "Expected null, a scalar literal, or a constant in @where",
        value.span.start,
      );
    left = {
      kind: "cmp",
      column,
      op: operator.text as "==" | "!=" | "<" | "<=" | ">" | ">=",
      value,
      span: token.span,
    };
  }
  while (true) {
    const kind = cursor.peek().kind;
    const next = kind === "AND" ? 2 : kind === "OR" ? 1 : 0;
    if (next <= precedence) return left;
    cursor.advance();
    left = { kind: kind === "AND" ? "and" : "or", left, right: parseWhere(cursor, next) };
  }
}

function parseTerm(cursor: Cursor, allowProperty = false): TermNode {
  const tok = cursor.peek();

  switch (tok.kind) {
    case "RUNTIME":
      cursor.advance();
      return { kind: "runtime", name: tok.text.slice(1), span: tok.span };
    case "STRING":
      return parseStringConstant(cursor);
    case "INTEGER":
      return parseIntegerConstant(cursor);
    case "TRUE":
      return parseBooleanConstant(cursor, true);
    case "FALSE":
      return parseBooleanConstant(cursor, false);
    case "TYPE_NAME":
      return parseIdentity(cursor);
    case "IDENT": {
      const receiver = parseVariable(cursor);
      if (!allowProperty || cursor.peek().kind !== "DOT") return receiver;
      cursor.advance();
      const property = cursor.expect("IDENT");
      if (property.text.startsWith("_"))
        throw new ParseError("Property names cannot begin with an underscore", property.span.start);
      return {
        kind: "property-access",
        receiver,
        property: property.text,
        span: { start: receiver.span.start, end: property.span.end },
      };
    }
    default:
      throw new ParseError(
        `Expected a term (value, identity, or variable), got '${tok.text}'`,
        tok.span.start,
      );
  }
}

function parseStringConstant(cursor: Cursor): Extract<ConstantNode, { kind: "string" }> {
  const tok = cursor.expect("STRING");
  const value = JSON.parse(tok.text);
  return { kind: "string", value, span: tok.span };
}

function parseIntegerConstant(cursor: Cursor): ConstantNode {
  const tok = cursor.expect("INTEGER");
  try {
    return { kind: "integer", value: parseInt64(tok.text), span: tok.span };
  } catch (error) {
    throw new ParseError(
      error instanceof Error ? error.message : "Invalid integer",
      tok.span.start,
    );
  }
}

function parseBooleanConstant(cursor: Cursor, value: boolean): ConstantNode {
  const tok = cursor.advance();
  return { kind: "boolean", value, span: tok.span };
}

/**
 * Parse an identity: TypeName ':' (STRING | IDENT | INTEGER | TRUE | FALSE).
 * The value is always stored as a string regardless of the token kind.
 */
function parseIdentity(cursor: Cursor): IdentityNode {
  const typeToken = cursor.expect("TYPE_NAME");
  const reserved = reservedIdentityTypeMessage(typeToken.text);
  if (reserved)
    throw new ParseError(
      `Type name "${typeToken.text}" is reserved and cannot be an identity type. Use a string, integer, or boolean literal for a primitive value.`,
      typeToken.span.start,
    );
  cursor.expect("COLON");

  const valTok = cursor.peek();
  let value: string;

  if (valTok.kind === "STRING") {
    cursor.advance();
    value = JSON.parse(valTok.text);
  } else if (
    valTok.kind === "IDENT" ||
    valTok.kind === "INTEGER" ||
    valTok.kind === "TRUE" ||
    valTok.kind === "FALSE" ||
    valTok.kind === "TYPE_NAME"
  ) {
    cursor.advance();
    value = valTok.text; // always a string
  } else {
    throw new ParseError(
      `Expected identity value after '${typeToken.text}:', got '${valTok.text}'`,
      valTok.span.start,
    );
  }

  const span: Span = { start: typeToken.span.start, end: valTok.span.end };
  return { kind: "identity", typeName: typeToken.text, id: value, span };
}

/**
 * Parse a plain variable: a lowercase identifier.
 * Identity and primitive qualifier syntax is handled by parsePredicateArg,
 * since qualifiers are only valid in predicate argument position.
 */
function parseVariable(cursor: Cursor): VariableNode {
  const nameToken = cursor.expect("IDENT");
  return { kind: "variable", name: nameToken.text, span: nameToken.span };
}

// ---------------------------------------------------------------------------
// Cursor
// ---------------------------------------------------------------------------

/**
 * A simple lookahead cursor over a token array. Maintains the current
 * position and provides expect/peek helpers for recursive descent.
 */
class Cursor {
  private pos = 0;
  anonymous = 0;
  programQuery = false;
  projection: string[] = [];
  usedQueryWildcard = false;

  constructor(
    private readonly tokens: Token[],
    private readonly source: string,
    public queryMode = false,
  ) {}

  /** Resolve the contextual keyword without consuming ordinary predicate calls. */
  tryAssumption(): VerifyStatement | undefined {
    if (this.peekAt(1)?.kind !== "LPAREN") return parseVerifyStatement(this);
    const position = this.pos;
    const anonymous = this.anonymous;
    try {
      return parseVerifyStatement(this);
    } catch (error) {
      if (!(error instanceof ParseError)) throw error;
      this.pos = position;
      this.anonymous = anonymous;
      return undefined;
    }
  }

  peek(): Token {
    return this.tokens[this.pos] ?? this.eofToken();
  }

  peekAt(offset: number): Token | undefined {
    return this.tokens[this.pos + offset];
  }

  advance(): Token {
    const tok = this.tokens[this.pos];
    if (tok && tok.kind !== "EOF") this.pos++;
    return tok ?? this.eofToken();
  }

  expect(kind: Token["kind"]): Token {
    const tok = this.peek();
    if (tok.kind !== kind) {
      throw new ParseError(
        `Expected ${kind}, got '${tok.text || "end of input"}' (${tok.kind})`,
        tok.span.start,
      );
    }
    return this.advance();
  }

  expectEOF(): void {
    const tok = this.peek();
    if (tok.kind !== "EOF") {
      throw new ParseError(`Unexpected token '${tok.text}' after clause`, tok.span.start);
    }
  }

  private eofToken(): Token {
    const last = this.tokens[this.tokens.length - 1];
    const pos = last?.span.end ?? 0;
    return { kind: "EOF", text: "", span: { start: pos, end: pos } };
  }
}

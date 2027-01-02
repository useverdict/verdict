import type { Node as SyntaxNode } from "web-tree-sitter";

/**
 * Format a parsed Verdict program CST into canonical style.
 *
 * Walks the tree-sitter CST and re-emits the source with canonical spacing,
 * trailing operators, and semicolons, preserving blank lines between items. Comments
 * are preserved at their structural positions.
 */
export function formatTree(tree: { rootNode: SyntaxNode }): string {
  const root = tree.rootNode;
  if (root.type !== "program") {
    throw new Error(`Expected program root node, got ${root.type}`);
  }
  return formatProgram(root);
}

// ---------------------------------------------------------------------------
// Program: top-level statements with preserved vertical spacing and
// comments interspersed.
// ---------------------------------------------------------------------------

function pushBlankLines(lines: string[], lastEndRow: number, startRow: number): void {
  if (lastEndRow < 0) return;
  for (let gap = startRow - lastEndRow - 1; gap > 0; gap--) {
    lines.push("");
  }
}

function formatProgram(node: SyntaxNode): string {
  const parts: string[] = [];
  let lastEndRow = -1;

  // Track which comment indices have been consumed as inline comments
  const consumedComments = new Set<number>();

  // First pass: identify inline comments (on the same line as a preceding statement)
  for (let i = 0; i < node.childCount; i++) {
    if (
      node.child(i)!.type === "clause" ||
      node.child(i)!.type === "query_statement" ||
      node.child(i)!.type === "assertion_statement" ||
      node.child(i)!.type === "tag_block" ||
      node.child(i)!.type === "commit_block" ||
      node.child(i)!.type === "query_block" ||
      node.child(i)!.type === "delete_statement" ||
      node.child(i)!.type === "test_block" ||
      node.child(i)!.type === "verify_block" ||
      node.child(i)!.type === "data_invariant" ||
      node.child(i)!.type === "assume_statement" ||
      node.child(i)!.type === "fact_declaration" ||
      isScalarStatement(node.child(i)!)
    ) {
      const inlineIdx = findInlineCommentIndex(node, i);
      if (inlineIdx >= 0) consumedComments.add(inlineIdx);
    }
  }

  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i)!;

    if (child.type === "comment") {
      // Skip comments already consumed as inline
      if (consumedComments.has(i)) continue;

      pushBlankLines(parts, lastEndRow, child.startPosition.row);
      parts.push(child.text);
      lastEndRow = child.endPosition.row;
      continue;
    }

    if (
      child.type === "database_directive" ||
      child.type === "profile_directive" ||
      child.type === "clause" ||
      child.type === "query_statement" ||
      child.type === "assertion_statement" ||
      child.type === "tag_block" ||
      child.type === "commit_block" ||
      child.type === "query_block" ||
      child.type === "delete_statement" ||
      child.type === "test_block" ||
      child.type === "verify_block" ||
      child.type === "data_invariant" ||
      child.type === "assume_statement" ||
      child.type === "fact_declaration" ||
      isScalarStatement(child)
    ) {
      const inlineComment =
        findInlineCommentIndex(node, i) >= 0 ? node.child(findInlineCommentIndex(node, i))! : null;

      pushBlankLines(parts, lastEndRow, child.startPosition.row);

      let statementLine = formatStatement(child);
      if (inlineComment) {
        statementLine += " " + inlineComment.text;
      }
      parts.push(statementLine);
      lastEndRow = inlineComment?.endPosition.row ?? child.endPosition.row;
      continue;
    }
  }

  if (parts.length === 0) return "";
  return parts.join("\n") + "\n";
}

function formatAnnotation(node: SyntaxNode): string {
  if (node.descendantsOfType("comment").length) return node.text;
  if (node.firstChild?.text === "@primary_key") return `@primary_key(${node.namedChild(0)!.text})`;
  if (node.firstChild?.text !== "@where") return node.text;
  function expression(part: SyntaxNode, parent = 0): string {
    if (part.type === "where_group") return expression(part.namedChild(0)!, parent);
    if (part.type === "where_comparison")
      return part.children
        .filter(isNode)
        .map((token) => token.text)
        .join(" ");
    const precedence = part.type === "where_or" ? 1 : 2;
    const text = [
      expression(part.namedChild(0)!, precedence),
      part.child(1)!.text,
      expression(part.namedChild(1)!, precedence),
    ].join(" ");
    return precedence < parent ? `(${text})` : text;
  }
  return `@where(${expression(node.namedChild(0)!)})`;
}
function labelPrefix(node: SyntaxNode): string {
  const label = findChildByType(node, "label");
  return label ? label.text + ": " : "";
}

function formatFactDeclaration(node: SyntaxNode): string {
  const annotations = node.namedChildren
    .filter(isNode)
    .filter((child) => child.type === "fact_declaration_annotation")
    .map(formatAnnotation);
  const name = findChildByType(node, "pred_name")!.text;
  const types = findChildByType(node, "declaration_types");
  const constraints =
    types?.namedChildren
      .filter(isNode)
      .filter((child) => child.type === "declaration_type")
      .map((child) => {
        const term = child.namedChildren.filter(isNode).find((part) => part.type !== "comment");
        return term ? formatTerm(term) : child.text;
      }) ?? [];
  const comments: string[] = [];
  const collect = (part: SyntaxNode): void => {
    // Annotation text already retains its nested comments in place.
    if (part.type === "fact_declaration_annotation") return;
    if (part.type === "comment") comments.push(part.text);
    else part.namedChildren.filter(isNode).forEach(collect);
  };
  collect(node);
  return [
    ...comments,
    ...annotations,
    `${labelPrefix(node)}declare ${name}(${constraints.join(", ")});`,
  ].join("\n");
}

/** Format one statement using the same representation at root and in tests. */
function formatStatement(node: SyntaxNode): string {
  if (node.type === "database_directive") return node.text;
  if (node.type === "profile_directive") {
    if (findChildByType(node, "comment")) return node.text;
    return `@profile(${findChildByType(node, "string")!.text})`;
  }
  if (node.type === "test_block" || node.type === "verify_block")
    return formatBlock(
      node,
      `${labelPrefix(node)}${node.type === "test_block" ? "test" : "verify"} ${findChildByType(node, "string")!.text}`,
    );
  if (node.type === "assume_statement" || node.type === "data_invariant") return formatAssume(node);
  if (node.type === "query_block") {
    const label = findChildByType(node, "label")?.text;
    return formatBlock(node, `${label === undefined ? "" : `${label}: `}query`);
  }
  if (node.type === "tag_block") return formatBlock(node, "@tag(" + tags(node).join(", ") + ")");
  if (node.type === "commit_block") return formatBlock(node, labelPrefix(node) + "commit");
  if (node.type === "delete_statement") return formatDelete(node);
  if (node.type === "fact_declaration") return formatFactDeclaration(node);
  if (node.type === "assertion_statement") return formatAssertion(node);
  if (isScalarStatement(node)) return formatScalarStatement(node);
  return formatClause(node);
}

function isScalarStatement(node: SyntaxNode): boolean {
  return (
    node.type === "runtime_declaration" ||
    node.type === "runtime_const_declaration" ||
    node.type === "runtime_assignment"
  );
}

/** Move embedded comments above the statement so scalar values fit on one line. */
function formatScalarStatement(node: SyntaxNode): string {
  const name = node.childForFieldName("name")!.text;
  const type = node.childForFieldName("type");
  const comments = node.namedChildren
    .filter(isNode)
    .flatMap((child) =>
      child.type === "comment"
        ? [child]
        : child.namedChildren.filter(isNode).filter((part) => part.type === "comment"),
    );
  const keyword =
    node.type === "runtime_declaration"
      ? "declare"
      : node.type === "runtime_const_declaration"
        ? "const"
        : "let";
  const definition = type
    ? `${name}: ${type.text}`
    : `${name} = ${formatTerm(node.childForFieldName("value")!)}`;
  return [
    ...comments.map((comment) => comment.text),
    `${labelPrefix(node)}${keyword} ${definition};`,
  ].join("\n");
}

/**
 * Format block statements without changing mutation order or dropping comments.
 * @param node Test or commit block containing source statements.
 * @param header Block keyword and optional test name.
 * @returns Canonical block source with every local statement indented.
 */
function formatBlock(node: SyntaxNode, header: string): string {
  const lines = [`${header} {`];
  let lastEndRow = -1;
  for (const child of node.namedChildren.filter(isNode)) {
    if (child.type === "tag" || child.type === "string" || child.type === "label") continue;
    if (child.type === "comment") {
      const previous = child.previousSibling;
      if (
        previous &&
        previous.type !== "string" &&
        previous.endPosition.row === child.startPosition.row
      ) {
        lines[lines.length - 1] += ` ${child.text}`;
        lastEndRow = child.endPosition.row;
      } else {
        pushBlankLines(lines, lastEndRow, child.startPosition.row);
        lines.push(`  ${child.text}`);
        lastEndRow = child.endPosition.row;
      }
      continue;
    }
    pushBlankLines(lines, lastEndRow, child.startPosition.row);
    lines.push(
      ...formatStatement(child)
        .split("\n")
        .map((line) => (line === "" ? "" : `  ${line}`)),
    );
    lastEndRow = child.endPosition.row;
  }
  lines.push("}");
  return lines.join("\n");
}

/**
 * Format a structural deletion while retaining comments embedded in its predicate.
 * @param node Delete statement containing one predicate.
 * @returns Canonical deletion with embedded comments moved above the statement.
 */
function tags(node: SyntaxNode): string[] {
  return node.namedChildren
    .filter(isNode)
    .filter((child) => child.type === "tag")
    .map((child) => child.text);
}

function formatDelete(node: SyntaxNode): string {
  if (!findChildByType(node, "predicate"))
    return labelPrefix(node) + "delete " + tags(node).join(" ") + ";";
  const predicate = findChildByType(node, "predicate")!;
  const formatted = formatPredicate(predicate);
  const comments = node.namedChildren
    .filter(isNode)
    .filter((child) => child.type === "comment")
    .map((child) => child.text);
  return [
    ...comments,
    ...formatted.hoistedComments,
    `${labelPrefix(node)}delete ${[formatted.text, ...tags(node)].join(" ")};`,
  ].join("\n");
}

/**
 * Format set comparisons and hoist embedded comments without dropping them.
 * @param node Assertion with an optional comparison and expected predicate set.
 * @returns Canonical assertion source preceded by any embedded comments.
 */
function formatAssertion(node: SyntaxNode): string {
  const comments: string[] = [];
  const collect = (part: SyntaxNode): void => {
    // Annotation text already retains its nested comments in place.
    if (part.type === "fact_declaration_annotation") return;
    if (part.type === "comment") comments.push(part.text);
    else part.namedChildren.filter(isNode).forEach(collect);
  };
  for (const child of node.namedChildren.filter(isNode)) {
    if (child.type !== "body") collect(child);
  }
  const predicate = findChildByType(node, "predicate")!;
  const negated = node.children.filter(isNode).some((part) => part.type === "not");
  const queried = node.children.filter(isNode).some((part) => part.type === "?");
  let statement = `${labelPrefix(node)}assert ${negated ? "not " : ""}${formatPredicate(predicate).text}${queried ? "?" : ""}`;
  const comparison = findChildByType(node, "set_comparison");
  if (comparison) {
    const set = findChildByType(node, "predicate_set")!;
    const predicates = set.namedChildren.filter(isNode).filter((part) => part.type === "predicate");
    const values = predicates.map((part) => formatPredicate(part).text);
    statement += ` ${comparison.text} ${values.length ? `{ ${values.join(", ")} }` : "{}"}`;
  }
  const body = findChildByType(node, "body");
  if (body) statement += " if\n" + formatBody(body, 1);
  return [...comments, statement + ";"].join("\n");
}

/**
 * Look for a comment node immediately after the statement at index `statementIndex`
 * that is on the same line as the statement's end. Returns the child index or -1.
 */
function findInlineCommentIndex(parent: SyntaxNode, statementIndex: number): number {
  const statement = parent.child(statementIndex)!;
  const next = parent.child(statementIndex + 1);
  if (next && next.type === "comment" && next.startPosition.row === statement.endPosition.row) {
    return statementIndex + 1;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Clause: (label ':')? predicate ('if' body)? ';'?
// ---------------------------------------------------------------------------

function formatClause(node: SyntaxNode): string {
  let result = "";

  const label = node.childForFieldName("label") ?? findChildByType(node, "label");
  const predicateNode = findChildByType(node, "predicate")!;
  const body = findChildByType(node, "body");

  const { text: predicateText, hoistedComments } = formatPredicate(predicateNode);
  hoistedComments.unshift(
    ...node.namedChildren
      .filter(isNode)
      .filter((part) => part.type === "comment")
      .map((part) => part.text),
  );

  // Hoisted comments from inside the predicate's arg list are
  // prepended as separate lines before the statement.
  if (hoistedComments.length > 0) {
    result += hoistedComments.join("\n") + "\n";
  }

  if (label) {
    result += label.text + ": ";
  }

  result += predicateText;

  if (body) {
    result += " if\n" + formatBody(body, 1);
  }

  for (const tag of tags(node)) result += " " + tag;
  result += node.type === "query_statement" ? "?;" : ";";
  return result;
}

/** Format a constraint inline, followed by an optional multiline condition. */
function formatAssume(node: SyntaxNode): string {
  const constraint = node.childForFieldName("constraint")!;
  const condition = node.namedChildren.filter(isNode).filter((child) => child.type === "body")[1];
  const rationale = findChildByType(node, "string");
  const annotation =
    node.type === "data_invariant"
      ? "@data_invariant" + (rationale ? "(" + rationale.text + ")" : "") + " "
      : "";
  let statement = annotation + labelPrefix(node) + "assume " + formatBody(constraint, 0);
  if (condition) statement += " if\n" + formatBody(condition, 1);
  const comments = [
    ...node.namedChildren.filter(isNode).filter((child) => child.type === "comment"),
    ...constraint.descendantsOfType("comment").filter(isNode),
  ];
  return [...comments.map((comment) => comment.text), statement + ";"].join("\n");
}

/** Format a body expression, preserving parentheses around the root expression. */
function formatBody(body: SyntaxNode, indent: number): string {
  const expr = body.namedChildren.filter(isNode).find((child) => child.type !== "comment")!;
  if (isParenthesized(body, expr)) {
    return "  ".repeat(indent) + "(" + formatExpression(expr, 0) + ")";
  }
  return formatExpression(expr, indent);
}

// ---------------------------------------------------------------------------
// Body expression: or_expr | and_expr | not_expr | comparison | predicate
// ---------------------------------------------------------------------------

/**
 * Format an expression node. For compound expressions at the body level,
 * each operand goes on its own line with trailing operator.
 *
 * @param indent - indentation level (0 = inline, 1+ = multi-line body)
 */
function formatExpression(node: SyntaxNode, indent: number): string {
  const prefix = "  ".repeat(indent);

  switch (node.type) {
    case "or_expr":
      return formatBinaryChain(node, "or", indent);

    case "and_expr":
      return formatBinaryChain(node, "and", indent);

    case "not_expr": {
      const operand = node.namedChildren.filter(isNode).find((c) => c.type !== "comment")!;
      const parenWrapped = isParenthesized(node, operand);
      const inner = formatExpression(operand, 0);
      return prefix + "not " + (parenWrapped ? "(" + inner + ")" : inner);
    }

    case "comparison":
      return prefix + formatComparison(node);

    case "predicate":
      // In body expressions, hoisted comments from predicates are dropped
      // (they only make sense at the statement level where formatClause handles them).
      return prefix + formatPredicate(node).text;

    default:
      // For any unexpected node types, preserve the source text
      return prefix + node.text;
  }
}

/**
 * Format an and/or chain. At indent > 0 (multi-line), each operand is on
 * its own line with the operator trailing the previous operand. At indent 0
 * (inline), everything stays on one line.
 *
 * Nested compound expressions (e.g. and_expr inside or_expr) stay inline
 * because only the outermost compound triggers multi-line formatting.
 * Parenthesized sub-expressions are detected by checking if the operand
 * is preceded by an anonymous '(' token in the parent.
 */
function formatBinaryChain(node: SyntaxNode, operator: string, indent: number): string {
  // Separate operands from comment extras
  const operands = node.namedChildren.filter(isNode).filter((c) => c.type !== "comment");
  const prefix = "  ".repeat(indent);

  if (indent === 0) {
    // Inline: join with spaces, wrapping parenthesized operands.
    // Comments are dropped in inline mode — there's no good place for them.
    const parts = operands.map((op) => {
      const wrapped = isParenthesized(node, op);
      const text = formatExpression(op, 0);
      return wrapped ? "(" + text + ")" : text;
    });
    return parts.join(` ${operator} `);
  }

  // Multi-line: trailing operators. Nested compound expressions stay inline.
  // Comments are emitted between operand lines based on their source position.
  const comments = node.namedChildren.filter(isNode).filter((c) => c.type === "comment");
  const lines: string[] = [];

  for (let i = 0; i < operands.length; i++) {
    const op = operands[i];

    // Emit any comments that appear before this operand (leading comments).
    // A comment is leading if it starts after the previous operand ends
    // and before this operand starts.
    const prevEnd = i > 0 ? operands[i - 1].endPosition.row : -1;
    for (const comment of comments) {
      if (comment.startPosition.row > prevEnd && comment.startPosition.row < op.startPosition.row) {
        lines.push(prefix + comment.text);
      }
    }

    const wrapped = isParenthesized(node, op);
    const isNestedCompound = op.type === "and_expr" || op.type === "or_expr";
    const inlineNested = wrapped || isNestedCompound;
    const formatted = formatExpression(op, inlineNested ? 0 : indent);
    let text = wrapped
      ? prefix + "(" + formatted + ")"
      : isNestedCompound
        ? prefix + formatted
        : formatted;

    // Check for trailing inline comment on the same row as this operand.
    const trailingComment = comments.find((c) => c.startPosition.row === op.endPosition.row);

    if (i < operands.length - 1) {
      text += ` ${operator}`;
      if (trailingComment) {
        text += " " + trailingComment.text;
      }
      lines.push(text);
    } else {
      if (trailingComment) {
        text += " " + trailingComment.text;
      }
      lines.push(text);
    }
  }
  return lines.join("\n");
}

/**
 * Check if a named child node is wrapped in parentheses in the source.
 * In the CST, parenthesized expressions have anonymous '(' and ')' tokens
 * as siblings of the named expression node.
 */
function isParenthesized(parent: SyntaxNode, child: SyntaxNode): boolean {
  const prev = child.previousSibling;
  return prev !== null && !prev.isNamed && prev.type === "(";
}

// ---------------------------------------------------------------------------
// Predicate: pred_name '(' arg_list? ')'
// ---------------------------------------------------------------------------

/**
 * Format result that may include hoisted comments — comments that were
 * inside a predicate's argument list and need to be moved to a preceding line.
 */
type FormatResult = { text: string; hoistedComments: string[] };

function formatPredicate(node: SyntaxNode): FormatResult {
  const predName = findChildByType(node, "pred_name")!;
  const argList = findChildByType(node, "arg_list");

  if (!argList) {
    return { text: predName.text + "()", hoistedComments: [] };
  }

  const { text, hoistedComments } = formatArgList(argList);
  return { text: predName.text + "(" + text + ")", hoistedComments };
}

function formatArgList(node: SyntaxNode): FormatResult {
  // Comments inside argument lists are hoisted to a preceding line —
  // they can't stay inline because the canonical format is single-line.
  const hoistedComments: string[] = [];
  const terms: string[] = [];

  for (const child of node.namedChildren.filter(isNode)) {
    if (child.type === "comment") {
      hoistedComments.push(child.text);
    } else {
      terms.push(formatTerm(child));
    }
  }

  return { text: terms.join(", "), hoistedComments };
}

// ---------------------------------------------------------------------------
// Terms: identity | variable | boolean | string | integer
// ---------------------------------------------------------------------------

function formatTerm(node: SyntaxNode): string {
  switch (node.type) {
    case "anonymous_variable": {
      const qualifier = findChildByType(node, "type_name");
      const wildcard = node.text[0];
      return qualifier ? `${wildcard}: ${qualifier.text}` : wildcard;
    }
    case "demand_variable":
      return "?" + formatTerm(findChildByType(node, "variable")!);
    case "property_access":
      return (
        formatTerm(findChildByType(node, "variable")!) +
        "." +
        findChildByType(node, "property_name")!.text
      );
    case "identity": {
      const typeName = findChildByType(node, "type_name")!;
      const identValue = findChildByType(node, "ident_value")!;
      // ident_value may contain a string child or be a bare token
      const valueText =
        identValue.namedChildren.filter(isNode).length > 0
          ? identValue.namedChildren.filter(isNode)[0].text
          : identValue.text;
      return typeName.text + ":" + valueText;
    }

    case "variable": {
      const varName = findChildByType(node, "var_name")!;
      const typeName = findChildByType(node, "type_name");
      if (typeName) {
        return varName.text + ": " + typeName.text;
      }
      return varName.text;
    }

    case "boolean":
    case "string":
    case "integer":
      return node.text;

    default:
      return node.text;
  }
}

// ---------------------------------------------------------------------------
// Comparison: term comp_op term
// ---------------------------------------------------------------------------

function formatComparison(node: SyntaxNode): string {
  // Children: term, comp_op, term (with possible unnamed tokens)
  const terms = node.namedChildren.filter(isNode).filter((c) => c.type !== "comp_op");
  const compOp = findChildByType(node, "comp_op")!;

  return formatTerm(terms[0]) + " " + compOp.text + " " + formatTerm(terms[1]);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function findChildByType(node: SyntaxNode, type: string): SyntaxNode | null {
  for (let i = 0; i < node.childCount; i++) {
    const child = node.child(i)!;
    if (child.type === type) return child;
  }
  return null;
}

/** Narrows nullable tree-sitter child entries before formatting their text and positions. */
function isNode(node: SyntaxNode | null): node is SyntaxNode {
  return node !== null;
}

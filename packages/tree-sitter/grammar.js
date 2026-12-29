/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

/**
 * Tree-sitter grammar for the Verdict language.
 *
 * This grammar produces a concrete syntax tree (CST) that preserves all trivia
 * (comments, whitespace, optional semicolons) for use by the formatter and LSP.
 *
 * The grammar mirrors the PEG spec in docs/core-tech/policy-language-spec.md.
 */
module.exports = grammar({
  name: "verdict",

  // Whitespace and comments are automatically skipped between tokens.
  // Comments are preserved as named nodes in the CST.
  extras: ($) => [/\s/, $.comment],

  // The word token enables tree-sitter's keyword extraction — reserved words
  // ('if', 'and', 'or', 'not', 'true', 'false') are pulled out of the
  // identifier space so they don't match as names.
  word: ($) => $.identifier,

  conflicts: ($) => [
    [$._query_term, $._argument],
    [$._query_term, $._term],
    [$.variable, $.query_variable],
  ],

  rules: {
    // A program contains declarative statements, queries, and tests.
    program: ($) =>
      repeat(
        choice(
          $._statement,
          $.test_block,
          $.invariant_block,
          $.assume_statement,
          $.database_directive,
          $.profile_directive,
        ),
      ),
    _statement: ($) =>
      choice(
        $.clause,
        $.query_statement,
        $.assertion_statement,
        $.fact_declaration,
        $.commit_block,
        $.delete_statement,
        $.query_block,
        $.runtime_declaration,
        $.runtime_const_declaration,
        $.runtime_assignment,
      ),

    query_block: ($) =>
      seq(
        optional(
          seq(
            alias(
              choice(
                $.identifier,
                "test",
                "assert",
                "declare",
                "commit",
                "delete",
                "query",
                "const",
                "let",
                "invariant",
                "assume",
              ),
              $.label,
            ),
            ":",
          ),
        ),
        "query",
        "{",
        repeat(
          choice(
            $.clause,
            $.query_statement,
            $.assertion_statement,
            $.fact_declaration,
            $.runtime_assignment,
          ),
        ),
        "}",
        optional(";"),
      ),

    commit_block: ($) =>
      seq(
        "commit",
        "{",
        repeat(choice($.insert_statement, $.delete_statement)),
        "}",
        optional(";"),
      ),
    insert_statement: ($) => seq(alias($.query_predicate, $.predicate), optional(";")),
    delete_statement: ($) => seq("delete", alias($.query_predicate, $.predicate), optional(";")),

    database_directive: ($) => seq("@database", "(", $.string, ")", optional(";")),
    profile_directive: ($) => seq("@profile", "(", $.string, ")", optional(";")),
    fact_declaration_annotation: ($) =>
      choice(
        "@context",
        seq("@primary_key", "(", $.string, ")"),
        seq("@where", "(", $._where_expression, ")"),
        seq(
          "@table",
          "(",
          $.string,
          repeat1(
            seq(
              ",",
              choice($.identifier, alias($._underscore_name, $.identifier), $.string),
              ":",
              $.string,
            ),
          ),
          ")",
        ),
      ),
    _where_expression: ($) => choice($.where_comparison, $.where_and, $.where_or, $.where_group),
    where_group: ($) => seq("(", $._where_expression, ")"),
    where_and: ($) => prec.left(2, seq($._where_expression, "and", $._where_expression)),
    where_or: ($) => prec.left(1, seq($._where_expression, "or", $._where_expression)),
    where_comparison: ($) =>
      seq(
        choice($.identifier, alias($._underscore_name, $.identifier), $.string),
        choice("==", "!="),
        choice("null", $.string, $.boolean, $.integer, $.runtime_constant),
      ),
    fact_declaration: ($) =>
      seq(
        repeat($.fact_declaration_annotation),
        "declare",
        alias(
          choice(
            $.identifier,
            "test",
            "assert",
            "declare",
            "commit",
            "delete",
            "query",
            "const",
            "let",
            "invariant",
            "assume",
          ),
          $.pred_name,
        ),
        "(",
        optional($.declaration_types),
        ")",
        optional(";"),
      ),
    declaration_types: ($) => seq($.declaration_type, repeat(seq(",", $.declaration_type))),
    declaration_type: ($) =>
      choice($.type_name, $.variable, $.identity, $.boolean, $.string, $.integer, "*", "_"),

    runtime_declaration: ($) =>
      seq(
        "declare",
        field("name", $.runtime_constant),
        ":",
        field("type", choice($.type_name, alias($.identifier, $.type_name))),
        ";",
      ),
    runtime_const_declaration: ($) =>
      seq("const", field("name", $.runtime_constant), "=", field("value", $._scalar_literal), ";"),
    runtime_assignment: ($) =>
      seq("let", field("name", $.runtime_constant), "=", field("value", $._scalar_literal), ";"),
    _scalar_literal: ($) => choice($.identity, $.boolean, $.string, $.integer),

    test_block: ($) => seq("test", $.string, "{", repeat($._statement), "}"),
    // Trailing `;` matches `test_block`: both blocks close at `}` without one.
    invariant_block: ($) =>
      seq(
        "invariant",
        $.string,
        "{",
        repeat(choice($.assume_statement, alias($.invariant_assertion, $.assertion_statement))),
        "}",
      ),
    assume_statement: ($) =>
      seq("assume", field("constraint", $.body), optional(seq("if", $.body)), optional(";")),
    invariant_assertion: ($) =>
      seq("assert", optional("not"), $.predicate, optional(seq("if", $.body)), optional(";")),

    assertion_statement: ($) =>
      seq(
        "assert",
        optional("not"),
        alias($.query_predicate, $.predicate),
        optional("?"),
        optional(seq($.set_comparison, $.predicate_set)),
        optional(";"),
      ),
    set_comparison: (_) => choice("equals", "contains"),
    predicate_set: ($) =>
      seq("{", optional(seq($.predicate, repeat(seq(",", $.predicate)), optional(","))), "}"),

    // Clause ← (Label ':')? Head ('if' Body)? ';'?
    clause: ($) =>
      seq(
        optional(
          seq(
            alias(
              choice(
                $.identifier,
                "test",
                "assert",
                "declare",
                "commit",
                "delete",
                "query",
                "const",
                "let",
                "invariant",
                "assume",
              ),
              $.label,
            ),
            ":",
          ),
        ),
        $.predicate,
        optional(seq("if", $.body)),
        optional(";"),
      ),

    query_statement: ($) =>
      seq(
        optional(
          seq(
            alias(
              choice(
                $.identifier,
                "test",
                "assert",
                "declare",
                "commit",
                "delete",
                "query",
                "const",
                "let",
                "invariant",
                "assume",
              ),
              $.label,
            ),
            ":",
          ),
        ),
        alias($.query_predicate, $.predicate),
        "?",
        optional(";"),
      ),
    query_predicate: ($) =>
      seq(
        alias(
          choice(
            $.identifier,
            "test",
            "assert",
            "declare",
            "commit",
            "delete",
            "query",
            "const",
            "let",
            "invariant",
            "assume",
          ),
          $.pred_name,
        ),
        "(",
        optional(alias($.query_arg_list, $.arg_list)),
        ")",
      ),
    query_arg_list: ($) => seq($._query_term, repeat(seq(",", $._query_term))),
    _query_term: ($) =>
      choice(
        $.identity,
        alias($.query_variable, $.variable),
        $.boolean,
        $.string,
        $.integer,
        $.runtime_constant,
        $.demand_variable,
        $.anonymous_variable,
        alias($.query_star, $.anonymous_variable),
      ),
    query_variable: ($) =>
      prec(
        -1,
        seq(
          alias(choice($.identifier, $._underscore_name, "invariant", "assume"), $.var_name),
          optional(
            seq(
              ":",
              choice($.type_name, alias($.identifier, $.type_name), alias("*", $.type_name)),
            ),
          ),
        ),
      ),
    demand_variable: ($) => seq("?", alias($.query_variable, $.variable)),
    anonymous_variable: ($) => seq("_", optional($._qualifier)),
    query_star: ($) => seq("*", optional($._qualifier)),
    _qualifier: ($) => seq(":", choice($.type_name, alias($.identifier, $.type_name))),

    // Line comment: // until end of line.
    comment: (_) => token(seq("//", /[^\n]*/)),

    // Body is the named entry point for the expression after 'if'.
    // It wraps _expression so the 'if' clause produces a single named
    // 'body' node, while parenthesized sub-expressions recurse through
    // _expression without extra wrapping.
    body: ($) => $._expression,

    // _expression is the hidden recursive rule for the boolean expression
    // precedence hierarchy. Parenthesized groups recurse here, not through
    // body, avoiding redundant body nodes in the CST.
    _expression: ($) => choice($.or_expr, $._and_expr),

    or_expr: ($) => seq($._and_expr, repeat1(seq("or", $._and_expr))),

    _and_expr: ($) => choice($.and_expr, $._not_expr),

    and_expr: ($) => seq($._not_expr, repeat1(seq("and", $._not_expr))),

    _not_expr: ($) => choice($.not_expr, $._atom),

    // not is right-recursive: 'not not p(x)' is valid.
    not_expr: ($) => seq("not", $._not_expr),

    // Atom: parenthesised expression, predicate call, or comparison.
    _atom: ($) =>
      choice($.comparison, alias($.body_predicate, $.predicate), seq("(", $._expression, ")")),

    // Comparison: Term CompOp Term
    comparison: ($) => seq($._body_term, $.comp_op, $._body_term),

    _body_term: ($) => choice($._term, $.property_access),
    property_access: ($) => seq($.variable, ".", alias($.identifier, $.property_name)),
    body_predicate: ($) =>
      seq(
        alias(
          choice(
            $.identifier,
            "test",
            "assert",
            "declare",
            "commit",
            "delete",
            "query",
            "const",
            "let",
            "invariant",
            "assume",
          ),
          $.pred_name,
        ),
        "(",
        optional(alias($.body_arg_list, $.arg_list)),
        ")",
      ),
    body_arg_list: ($) => seq($._body_argument, repeat(seq(",", $._body_argument))),
    _body_argument: ($) => choice($._argument, $.property_access),

    comp_op: (_) => choice("=", "!=", "<", "<=", ">", ">="),

    predicate: ($) =>
      seq(
        alias(
          choice(
            $.identifier,
            "test",
            "assert",
            "declare",
            "commit",
            "delete",
            "query",
            "const",
            "let",
            "invariant",
            "assume",
          ),
          $.pred_name,
        ),
        "(",
        optional($.arg_list),
        ")",
      ),

    arg_list: ($) => seq($._argument, repeat(seq(",", $._argument))),
    _argument: ($) => choice($._term, $.anonymous_variable),

    _term: ($) =>
      choice($.identity, $.variable, $.boolean, $.string, $.integer, $.runtime_constant),

    // Identity: TypeName ':' value — the value is always a string key.
    // Unquoted values accept a broader character set than identifiers
    // (can start with digits, uppercase, etc.) since they're opaque keys,
    // not language identifiers. Use quoted strings for special characters.
    identity: ($) => seq($.type_name, ":", $.ident_value),

    ident_value: ($) => choice($.string, /[a-zA-Z0-9_]+/),

    // Variable: a lowercase identifier, optionally qualified with a type.
    variable: ($) =>
      prec(
        -1,
        seq(
          alias(choice($.identifier, $._underscore_name, "invariant", "assume"), $.var_name),
          optional($._qualifier),
        ),
      ),

    type_name: (_) => /[A-Z][a-zA-Z0-9]*/,

    // Single identifier token — label, pred_name, and var_name are all the
    // same lexically, distinguished by syntactic position via alias().
    _contextual_name: ($) =>
      choice(
        $.identifier,
        "test",
        "assert",
        "declare",
        "commit",
        "delete",
        "query",
        "const",
        "let",
        "invariant",
        "assume",
      ),
    identifier: (_) => /[a-z][a-zA-Z0-9_]*/,
    _underscore_name: (_) => /_[a-zA-Z0-9_]+/,

    runtime_constant: (_) => /\$[a-zA-Z_][a-zA-Z0-9_]*/,

    string: (_) => /"([^"\\]|\\.)*"/,
    integer: (_) => /-?[0-9]+/,
    // Boolean keywords — higher precedence than variable so 'true'/'false'
    // are recognized as booleans, not variables.
    boolean: (_) => prec(1, choice("true", "false")),
  },
});

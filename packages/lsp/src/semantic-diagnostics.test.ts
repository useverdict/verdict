import { beforeAll, describe, expect, it } from "vitest";
import { DiagnosticSeverity } from "vscode-languageserver";
import { createRequire } from "node:module";
import { getParser, type Parser } from "./parser.js";
import { extractSemanticDiagnostics } from "./semantic-diagnostics.js";
import { discoverFixtures, loadFixture } from "../../../test/test-fixtures/src/index.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../test/test-fixtures/fixtures",
);

let parser: Parser;

beforeAll(async () => {
  parser = await getParser({
    treeSitterWasm: join(dirname(require.resolve("web-tree-sitter")), "tree-sitter.wasm"),
    languageWasm: require.resolve("@useverdict/tree-sitter/wasm"),
  });
});

function errorAndWarningDiagnostics(root: Parameters<typeof extractSemanticDiagnostics>[0]) {
  return extractSemanticDiagnostics(root).filter(
    (diagnostic) =>
      diagnostic.severity === DiagnosticSeverity.Error ||
      diagnostic.severity === DiagnosticSeverity.Warning,
  );
}

function semanticDiagnosticsFor(source: string) {
  const tree = parser.parse(source);
  return errorAndWarningDiagnostics(tree.rootNode);
}

/**
 * Convert an LSP Diagnostic to the format used by fixture expectations.
 */
function toExpected(diag: {
  range: { start: { line: number } };
  severity?: number;
  message: string;
}) {
  return {
    line: diag.range.start.line,
    severity: diag.severity === DiagnosticSeverity.Warning ? "warning" : "error",
    message: diag.message,
  };
}

/**
 * Sort diagnostics by line, severity (error before warning), then message.
 * This ensures test comparisons are order-independent since the LSP produces
 * diagnostics in check-order (all errors then all warnings) while fixtures
 * annotate them by source line.
 */
function sortDiagnostics<T extends { line: number; severity: string; message: string }>(
  diags: T[],
): T[] {
  return [...diags].sort((a, b) => {
    if (a.line !== b.line) return a.line - b.line;
    // "error" < "warning" alphabetically, which gives us errors first.
    if (a.severity !== b.severity) return a.severity < b.severity ? -1 : 1;
    return a.message.localeCompare(b.message);
  });
}

describe("extractSemanticDiagnostics (error fixtures)", () => {
  const fixtures = discoverFixtures(join(fixturesDir, "errors"));

  for (const fixturePath of fixtures) {
    const name = fixturePath.split("/").pop()!.replace(".vd", "");

    it(name, () => {
      const { source, expected } = loadFixture(fixturePath);
      const diags = semanticDiagnosticsFor(source);
      const actual = sortDiagnostics(diags.map(toExpected));
      expect(actual).toEqual(sortDiagnostics(expected));
    });
  }
});

describe("extractSemanticDiagnostics (warning fixtures)", () => {
  const fixtures = discoverFixtures(join(fixturesDir, "warnings"));

  for (const fixturePath of fixtures) {
    const name = fixturePath.split("/").pop()!.replace(".vd", "");

    it(name, () => {
      const { source, expected } = loadFixture(fixturePath);
      const diags = semanticDiagnosticsFor(source);
      const actual = sortDiagnostics(diags.map(toExpected));
      expect(actual).toEqual(sortDiagnostics(expected));
    });
  }
});

describe("extractSemanticDiagnostics (valid fixtures)", () => {
  const fixtures = discoverFixtures(join(fixturesDir, "valid"));

  for (const fixturePath of fixtures) {
    const name = fixturePath.split("/").pop()!.replace(".vd", "");

    it(name, () => {
      const { source } = loadFixture(fixturePath);
      const diags = semanticDiagnosticsFor(source);
      expect(diags).toEqual([]);
    });
  }
});

describe("inline test diagnostics", () => {
  it("flags unbound bodyless clauses while allowing open assertions", () => {
    const diagnostics = semanticDiagnosticsFor(
      'test "invalid" { role(actor); assert allow(User:alice, action); }',
    );
    expect(diagnostics.map((item) => item.message)).toEqual([
      "Unsafe variable 'actor' in rule head: not bound by a positive body condition",
    ]);
  });

  it("warns about independent predicate arities across clauses and test blocks", () => {
    const diagnostics = semanticDiagnosticsFor(
      'allow(actor) if role(actor); test "invalid" { role(User:alice, "admin"); }',
    );
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        code: "mixed-arity",
        severity: DiagnosticSeverity.Warning,
        message:
          "Predicate 'role' is used with both 1 and 2 arguments; these are separate predicates",
      }),
    );
  });

  it("flags test integers outside the executable range", () => {
    const diagnostics = semanticDiagnosticsFor('test "large" { role(9223372036854775808); }');
    expect(diagnostics).toMatchObject([
      { message: expect.stringMatching(/int64 range/i), severity: DiagnosticSeverity.Error },
    ]);
  });
});

describe("fact declaration diagnostics", () => {
  it("suppresses missing heads only for declared predicate keys", () => {
    const tree = parser.parse(`declare member(User, Team);
      declare member(Team, Team);
      allow(actor) if member(actor, Team:eng) and unknown(actor);
      other(actor) if member(actor);`);
    expect(tree.rootNode.hasError).toBe(false);
    const errors = errorAndWarningDiagnostics(tree.rootNode).filter(
      (d) => d.code === "undefined-predicate" && d.severity === DiagnosticSeverity.Error,
    );
    expect(errors.map((d) => d.message)).toEqual([
      "Predicate unknown/1 is undefined",
      "Predicate member/1 is undefined",
    ]);
  });
});

describe("stored-only negation errors", () => {
  it("honors file-wide directives and reports invalid directive ranges", () => {
    const source =
      "blocked(x) if banned(x); allow(x) if not blocked(x);\n// @verdict:validate negation=unrestricted";
    expect(
      semanticDiagnosticsFor(source).filter((d) => String(d.code).startsWith("negated-")),
    ).toEqual([]);
    const invalid = "allow(User:alice);\n// @verdict:validate negation=invalid";
    expect(semanticDiagnosticsFor(invalid)).toContainEqual(
      expect.objectContaining({
        code: "invalid-validation-directive",
        severity: DiagnosticSeverity.Error,
        range: { start: { line: 1, character: 0 }, end: { line: 1, character: 37 } },
      }),
    );
  });
  it.each(["", "\n  "])(
    "reports publishing validation errors with source ranges: %j",
    async (prefix) => {
      const { parseProgram, validateProgramDeclarations } = await import("@useverdict/language");
      const source =
        prefix +
        "allow(x) if not blocked(x);\ndeclare blocked(User);\nblocked(x) if banned(x);\ndeclare banned(User);\nother(x) if not eq(x, User:alice);";
      const parsed = parseProgram(source);
      if (!parsed.ok) throw parsed.error;
      const errors = validateProgramDeclarations(parsed.program);
      const diagnostics = semanticDiagnosticsFor(source).filter(
        (d) => typeof d.code === "string" && d.code.startsWith("negated-"),
      );
      expect(diagnostics).toHaveLength(2);
      expect(diagnostics.map((d) => ({ code: d.code, message: d.message }))).toEqual(
        errors.map((e) => ({ code: "code" in e ? e.code : undefined, message: e.message })),
      );
      expect(diagnostics.every((d) => d.severity === DiagnosticSeverity.Error)).toBe(true);
      expect(diagnostics[0].range).toEqual({
        start: { line: prefix ? 1 : 0, character: prefix ? 14 : 12 },
        end: { line: prefix ? 1 : 0, character: prefix ? 28 : 26 },
      });
    },
  );
});

describe("language parser diagnostics", () => {
  it("reports lexical errors alongside tree-sitter syntax errors", () => {
    const tree = parser.parse('allow("first\nsecond");');
    expect(tree.rootNode.hasError).toBe(true);
    expect(errorAndWarningDiagnostics(tree.rootNode)).toContainEqual(
      expect.objectContaining({
        code: "policy-syntax",
        severity: DiagnosticSeverity.Error,
        message: "Unterminated string: newline inside string literal",
        range: { start: { line: 0, character: 12 }, end: { line: 1, character: 0 } },
      }),
    );
  });
});

describe("primitive type diagnostics", () => {
  it("recognizes primitive qualifier conflicts in the CST", () => {
    const source = "p(x: int) if q(x: string);";
    const tree = parser.parse(source);
    expect(tree.rootNode.hasError).toBe(false);
    expect(errorAndWarningDiagnostics(tree.rootNode)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: DiagnosticSeverity.Error,
          message: expect.stringContaining("conflicting type qualifiers"),
        }),
      ]),
    );
  });

  it.each(["p(x: number) if q(x);", "declare q(bool);", "p(Number:42);"])(
    "offers a corrective type error for %s",
    (source) => {
      const tree = parser.parse(source);
      expect(tree.rootNode.hasError).toBe(false);
      expect(errorAndWarningDiagnostics(tree.rootNode)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            severity: DiagnosticSeverity.Error,
            message: expect.stringMatching(/reserved.*(?:int|boolean)/),
          }),
        ]),
      );
    },
  );
});

it("accepts int64 endpoints in inline test diagnostics", () => {
  expect(
    semanticDiagnosticsFor(
      'test "large" { role(-9223372036854775808); assert role(9223372036854775807); }',
    ).filter((diagnostic) => diagnostic.severity === DiagnosticSeverity.Error),
  ).toEqual([]);
});

describe("authorization profile diagnostics", () => {
  it("reports nested authorization references at the predicate and honors general", () => {
    const source =
      "declare member(User); declare other(User); deny(User:bob); helper(x) if member(x) and (other(x) or deny(x));";
    const diagnostics = semanticDiagnosticsFor(source);
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        code: "authorization-predicate-reference",
        severity: DiagnosticSeverity.Error,
        range: {
          start: { line: 0, character: source.lastIndexOf("deny(") },
          end: { line: 0, character: source.lastIndexOf("deny(") + 7 },
        },
      }),
    );
    expect(
      semanticDiagnosticsFor('@profile("general")\n' + source).filter(
        (d) => d.severity === DiagnosticSeverity.Error,
      ),
    ).toEqual([]);
  });
});

describe("attribute access diagnostics", () => {
  it("uses has_attribute/3 declarations and excludes property names from variable and equality lints", () => {
    const source =
      "declare has_attribute(*, string, *); check(user) if user.email = user.email and user.email != user.email;";
    expect(semanticDiagnosticsFor(source)).toEqual([]);
    const missing = semanticDiagnosticsFor('check(user) if user.email = "a";');
    expect(missing.filter((d) => d.code === "undefined-predicate")).toHaveLength(1);
    expect(missing.find((d) => d.code === "undefined-predicate")?.range).toEqual({
      start: { line: 0, character: 15 },
      end: { line: 0, character: 25 },
    });
  });
  it("checks implicit has_attribute arity against explicit declarations", () => {
    const diagnostics = semanticDiagnosticsFor(
      'declare has_attribute(User, string); check(user) if user.email = "a";',
    );
    expect(
      diagnostics.some((d) =>
        d.message.includes(
          "Predicate 'has_attribute' is used with both 2 and 3 arguments; these are separate predicates",
        ),
      ),
    ).toBe(true);
  });
});

describe("declaration and attribute validation", () => {
  it("reports repeated documentation labels at the repeated declaration argument", () => {
    const source = "declare pair(subject: User, subject: User);";
    const diagnostics = semanticDiagnosticsFor(source);
    expect(diagnostics.find((d) => d.code === "repeated-declaration-variable")).toMatchObject({
      severity: DiagnosticSeverity.Error,
      range: { start: { line: 0, character: 28 }, end: { line: 0, character: 41 } },
    });
  });
  it.each([
    "declare has_attribute(User, string, int); check(user) if not (user.age > 18);",
    "declare blocked(User, string); check(user) if not blocked(user, reason);",
    'declare one(User); declare two(Document); check("ok") if not one(value: User) and not two(value: Document);',
  ])("accepts local bindings under unrestricted negation admission: %s", (rule) => {
    const source = `// @verdict:validate negation=unrestricted\n${rule}`;
    const diagnostics = semanticDiagnosticsFor(source);
    expect(diagnostics.filter((d) => d.severity === DiagnosticSeverity.Error)).toEqual([]);
  });
});

describe("mixed-arity warnings", () => {
  it.each([
    ["", true],
    ['@profile("general")', false],
    ["// @verdict:validate strict_arity=off", false],
    ['@profile("general")\n// @verdict:validate strict_arity=warn', true],
  ])("uses the profile default and explicit suppression: %s", (directive, warned) => {
    const source = "member(User:alice); member(User:alice, Organization:acme);";
    const factLine = directive ? directive.split("\n").length : 0;
    const diagnostics = semanticDiagnosticsFor(directive ? directive + "\n" + source : source);
    expect(diagnostics.filter((d) => d.severity === DiagnosticSeverity.Error)).toEqual([]);
    expect(diagnostics.filter((d) => d.code === "mixed-arity")).toEqual(
      warned
        ? [
            expect.objectContaining({
              severity: DiagnosticSeverity.Warning,
              range: {
                start: { line: factLine, character: source.indexOf("member(", 1) },
                end: { line: factLine, character: source.lastIndexOf(")") + 1 },
              },
            }),
          ]
        : [],
    );
  });
});

describe("program queries", () => {
  it.each([
    "role(User:alice);\nrole(person)?;\nselected: role(?person: User)?;",
    "p(1);p(1,2);p(x)?;",
  ])("admits general-profile program queries without policy warnings: %s", (source) => {
    const tree = parser.parse(source);
    expect(tree.rootNode.hasError).toBe(false);
    expect(errorAndWarningDiagnostics(tree.rootNode)).toEqual([]);
  });
});

describe("assertion program scopes", () => {
  it.each([
    'p(1); assert p(x) equals {p(1),}; test "local" { declare q(int); q(x) if p(x); q(?x)?; assert not q(_) contains {}; }',
  ])("admits general program semantics for assertion scopes: %s", (source) => {
    const tree = parser.parse(source);
    expect(tree.rootNode.hasError).toBe(false);
    expect(errorAndWarningDiagnostics(tree.rootNode)).toEqual([]);
  });
});

describe("fact transition diagnostics", () => {
  it.each(['p(1); p(1,2); commit { p(2); delete p(1); } test "local" { delete p(2); commit {} }'])(
    "admits general program semantics for mutation scopes: %s",
    (source) => {
      const tree = parser.parse(source);
      expect(tree.rootNode.hasError).toBe(false);
      expect(errorAndWarningDiagnostics(tree.rootNode)).toEqual([]);
    },
  );

  it("reports nonground mutations instead of treating them as unsafe clauses", () => {
    const source = 'commit { p(x); } test "local" { delete p(y); }';
    const tree = parser.parse(source);
    expect(tree.rootNode.hasError).toBe(false);
    expect(errorAndWarningDiagnostics(tree.rootNode).map((diagnostic) => diagnostic.code)).toEqual([
      "non-ground-mutation",
    ]);
  });
});

it("validates query-local rules against inherited declarations without leaking to siblings", () => {
  const source =
    "p(1); snapshot: query { declare q(int); q(x) if p(x); q(x)?; } query { other(x) if q(x); local(x); }";
  const tree = parser.parse(source);
  expect(tree.rootNode.hasError).toBe(false);
  const diagnostics = errorAndWarningDiagnostics(tree.rootNode);
  expect(
    diagnostics
      .filter((diagnostic) => diagnostic.code === "undefined-predicate")
      .map((diagnostic) => diagnostic.message),
  ).toEqual(["Predicate q/1 is undefined"]);
  expect(diagnostics.some((diagnostic) => /unsafe variable.*x/i.test(diagnostic.message))).toBe(
    true,
  );
});

it("reports semantic errors in policies with late root directives", () => {
  const tree = parser.parse(`@context declare authenticated(User);
    @database("sqlite")
    allow(user, "read", resource) if authenticated(user) and missing(resource);
    @profile("general")`);
  expect(tree.rootNode.hasError).toBe(false);
  expect(
    errorAndWarningDiagnostics(tree.rootNode)
      .filter((d) => d.code === "undefined-predicate")
      .map((d) => d.severity),
  ).toEqual([DiagnosticSeverity.Error]);
});

it("uses program defaults when imperative statements appear only in tests", () => {
  const source = 'p(1); p(1,2); test "local" { p(x)?; delete p(1); }';
  expect(semanticDiagnosticsFor(source)).toEqual([
    expect.objectContaining({ code: "mixed-arity", severity: DiagnosticSeverity.Warning }),
  ]);
});

it.each([
  ['@database("sqlite") declare p(int); p(x)?;', "imperative-program-statement"],
  ["// @verdict:validate mode=program\np(1); p(x)?;", "imperative-program-statement"],
  [
    '@profile("authorization")\n// @verdict:validate mode=script\nauthorize(1);',
    "reserved-authorization-predicate",
  ],
])("uses the resolved validation mode and profile: %s", (source, code) => {
  expect(semanticDiagnosticsFor(source)).toContainEqual(
    expect.objectContaining({ code, severity: DiagnosticSeverity.Error }),
  );
});

describe("inferred validation settings", () => {
  it.each([
    ["\n  p(1);", '// @verdict:validate mode=program and @profile("authorization")'],
    ["p(1); p(x)?;", '// @verdict:validate mode=script and @profile("general")'],
    ["// @verdict:validate mode=script\np(1);", '@profile("general")'],
    ['@profile("general")\np(1);', "// @verdict:validate mode=program"],
  ])("reports the selected mode and profile for %j", (source, inferred) => {
    const tree = parser.parse(source);
    const information = extractSemanticDiagnostics(tree.rootNode).filter(
      (diagnostic) => diagnostic.severity === DiagnosticSeverity.Information,
    );
    expect(information).toEqual([
      expect.objectContaining({
        code: "inferred-validation-settings",
        range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } },
        message: expect.stringContaining(`${inferred} to hide`),
      }),
    ]);
  });

  it("omits the hint after both settings are declared", () => {
    const tree = parser.parse('@profile("general")\n// @verdict:validate mode=script\np(1);');
    expect(extractSemanticDiagnostics(tree.rootNode)).toEqual([]);
  });
});

it.each([
  ["ok(x) if p(x, e);", "e", "_"],
  ["ok(x) if p(x, e: Environment);", "e", "_: Environment"],
  ["ok(e) if p(1, 2);", "e", "_"],
  ["ok(x) if p(x, 1) and x = e;", "e", null],
])("suggests a wildcard for a singleton predicate argument in %s", (source, name, wildcard) => {
  const diagnostic = semanticDiagnosticsFor(source).find(
    (entry) => entry.code === "singleton-variable",
  );
  const message = `Variable '${name}' appears only once in this rule`;
  expect(diagnostic?.message).toBe(
    wildcard ? message + `. Use '${wildcard}' if this argument is intentionally unused` : message,
  );
});

it.each(["ok(_value) if p(_value);", "ok(1) if p(1) and _value = 1;", "ok(1) if p(_value.field);"])(
  "warns when an underscore-prefixed name is used in %s",
  (source) => {
    expect(
      semanticDiagnosticsFor(source).filter((entry) => entry.code === "used-underscore-variable"),
    ).toEqual([
      expect.objectContaining({
        severity: DiagnosticSeverity.Warning,
        message: expect.stringContaining("Remove the leading underscore"),
      }),
    ]);
  },
);

it("parses filtered PostgreSQL mappings and diagnoses runtime operands", () => {
  const source = `@database("postgres")
declare $org_id: Organization;
@table("documents",id:"varchar")
@where(deleted_at == null and (visible == true or rank == -1))
@primary_key("id")
declare document(Document);`;
  expect(parser.parse(source).rootNode.hasError).toBe(false);
  expect(semanticDiagnosticsFor(source)).toEqual([]);
  expect(semanticDiagnosticsFor(source.replace("-1", "$org_id"))).toContainEqual(
    expect.objectContaining({ code: "unsupported-where-runtime" }),
  );
});

describe("verify semantics", () => {
  it("allows universally quantified variables", () => {
    expect(
      semanticDiagnosticsFor(
        '@profile("general") declare owns(User, Document); verify "ownership" { assume a = b if owns(a: User, d: Document) and owns(b, d); assert not owns(u: User, d: Document) if owns(v: User, d); }',
      ),
    ).toEqual([]);
  });

  it("checks predicate arity in assumptions and conditional assertions", () => {
    const diagnostics = semanticDiagnosticsFor(
      'verify "arity" { assume p(a,b,c,d) if q(); assert p(a,b,c,d) if q(); }',
    );
    expect(
      diagnostics.filter((d) =>
        d.message.startsWith("Predicates must have between 1 and 3 arguments"),
      ),
    ).toHaveLength(4);
  });

  it("accepts conjunctive and disjunctive assume constraints", () => {
    expect(
      semanticDiagnosticsFor(
        '@profile("general") declare p(User); declare q(User); verify "mix" { assume p(a) and q(a); assume (p(a) or q(a)) if p(a: User); assert not p(a) if q(a); }',
      ),
    ).toEqual([]);
  });

  it("accepts top-level assumptions without diagnostics", () => {
    expect(
      semanticDiagnosticsFor(
        '@profile("general") declare p(User); assume p(User:a); verify "a" { assert p(User:a); }',
      ),
    ).toEqual([]);
  });

  it("surfaces verify block validation errors with stable codes", () => {
    const diagnostics = semanticDiagnosticsFor(`
      @profile("general")
      declare p(User);
      declare q(Document);
      verify "empty" {}
      verify "invalid" {
        assert missing(u);
        assert q(d: User);
        assert p(u: User) if q(u: Document);
        assert p(w: Widget);
      }
    `);
    const codes = diagnostics.map((d) => d.code);
    expect(codes).toContain("empty-verify");
    expect(codes).toContain("undefined-predicate");
    expect(codes).toContain("argument-type-mismatch");
    expect(codes).toContain("conflicting-variable-type");
    expect(codes).toContain("unknown-type-qualifier");
  });
});

it("reports contradictory assumptions only on the affected verify block", async () => {
  const { extractAssumptionDiagnostics } = await import("./semantic-diagnostics.js");
  const source = `@profile("general") declare p(User); assume p(User:a);
verify "valid" { assert p(User:a); }
verify "invalid" { assume not p(User:a); assert p(User:a); }`;
  expect(await extractAssumptionDiagnostics(source)).toMatchObject([
    {
      code: "contradictory-assumptions",
      severity: DiagnosticSeverity.Error,
      range: { start: { line: 2, character: 0 } },
      message: expect.stringMatching(/contradictory/),
    },
  ]);
}, 30000);

it("warns about recursive assumption consistency only at insufficient depth", async () => {
  const { extractAssumptionDiagnostics } = await import("./semantic-diagnostics.js");
  const source = `@profile("general")
declare seed(User);
declare edge(User, User);
reach(x) if seed(x);
reach(y) if reach(x) and edge(x, y);
assume reach(User:b);
assume not seed(User:b);
verify "reach" { assert reach(User:b); }`;
  expect(await extractAssumptionDiagnostics(source, 1)).toMatchObject([
    {
      code: "unknown-assumption-consistency",
      severity: DiagnosticSeverity.Warning,
      message: expect.stringMatching(/depth 1/),
    },
  ]);
  expect(await extractAssumptionDiagnostics(source, 2)).toEqual([]);
}, 30000);

it("diagnoses an unbound variable in a labeled data invariant", () => {
  const diagnostics = semanticDiagnosticsFor(
    "d: declare p(int); @data_invariant guard: assume p(y) if p(x);",
  );
  expect(diagnostics).toContainEqual(
    expect.objectContaining({
      code: "invalid-data-invariant",
      message: expect.stringContaining("Unbound invariant variable y"),
    }),
  );
});

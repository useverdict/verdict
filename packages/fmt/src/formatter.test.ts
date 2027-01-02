import { describe, it, expect } from "vitest";
import { format } from "./index.js";

describe("Cycle 1: Spacing normalization and basic formatting", () => {
  it("formats a simple fact", async () => {
    expect(await format("allow(x)")).toBe("allow(x);\n");
  });

  it("normalizes spaces inside predicate parentheses", async () => {
    expect(await format("allow( x )")).toBe("allow(x);\n");
  });

  it("normalizes spaces around commas in arg lists", async () => {
    expect(await format("allow(x,y,z)")).toBe("allow(x, y, z);\n");
  });

  it("removes extra spaces around commas", async () => {
    expect(await format("allow(x ,  y , z)")).toBe("allow(x, y, z);\n");
  });

  it("formats identity with no spaces around colon", async () => {
    expect(await format("admin( User : alice )")).toBe("admin(User:alice);\n");
  });

  it("formats qualified variable with space after colon", async () => {
    expect(await format("allow( actor : User )")).toBe("allow(actor: User);\n");
  });

  it("formats string arguments", async () => {
    expect(await format('allow(  "view" )')).toBe('allow("view");\n');
  });

  it("formats integer arguments", async () => {
    expect(await format("budget( 42 )")).toBe("budget(42);\n");
  });

  it("formats boolean arguments", async () => {
    expect(await format("active( true )")).toBe("active(true);\n");
  });

  it("formats empty predicate", async () => {
    expect(await format("admin()")).toBe("admin();\n");
  });

  it("adds semicolon when missing", async () => {
    expect(await format("allow(x)")).toBe("allow(x);\n");
  });

  it("preserves existing semicolon", async () => {
    expect(await format("allow(x);")).toBe("allow(x);\n");
  });

  it("formats identity with quoted string value", async () => {
    expect(await format('admin(User:"alice@example.com")')).toBe(
      'admin(User:"alice@example.com");\n',
    );
  });

  it("formats multiple arguments of mixed types", async () => {
    expect(await format('allow(User:alice, "view", doc:Document)')).toBe(
      'allow(User:alice, "view", doc: Document);\n',
    );
  });

  it("formats negative integer", async () => {
    expect(await format("offset( -7 )")).toBe("offset(-7);\n");
  });
});

describe("inline test formatting", () => {
  it("preserves comments inside a test block", async () => {
    const source =
      'test "comments" {\n  // fixture\n  role(User:alice); // assignment\n  assert role(User:alice);\n}';
    expect(await format(source)).toBe(
      'test "comments" {\n  // fixture\n  role(User:alice); // assignment\n  assert role(User:alice);\n}\n',
    );
  });

  it("preserves comments inside test statements", async () => {
    const source =
      'test "comments" {\n  assert // reason\n    role(User:alice);\n  role(User:bob) // fixture\n  ;\n}';
    expect(await format(source)).toBe(
      'test "comments" {\n  // reason\n  assert role(User:alice);\n  // fixture\n  role(User:bob);\n}\n',
    );
  });
  it("preserves a blank line after an opening block comment", async () => {
    const source = 'test "comments" { // setup\n\n  role(User:alice);\n}';
    expect(await format(source)).toBe('test "comments" { // setup\n\n  role(User:alice);\n}\n');
  });
});

describe("Cycle 2: Rules with single-atom bodies", () => {
  it("formats rule with single predicate body on new line", async () => {
    expect(await format("allow(x) if admin(x)")).toBe("allow(x) if\n  admin(x);\n");
  });

  it("normalizes spacing around if", async () => {
    expect(await format("allow(x)  if  admin(x)")).toBe("allow(x) if\n  admin(x);\n");
  });

  it("formats rule with not in body", async () => {
    expect(await format("allow(x) if not banned(x)")).toBe("allow(x) if\n  not banned(x);\n");
  });

  it("formats rule with comparison in body", async () => {
    expect(await format("check(x) if n > 100")).toBe("check(x) if\n  n > 100;\n");
  });

  it("formats label on rule", async () => {
    expect(await format("my_label: allow(x)")).toBe("my_label: allow(x);\n");
  });

  it("formats label on rule with body", async () => {
    expect(await format("admin_access: allow(x) if admin(x)")).toBe(
      "admin_access: allow(x) if\n  admin(x);\n",
    );
  });

  it("normalizes spacing around label colon", async () => {
    expect(await format("my_label :  allow(x)")).toBe("my_label: allow(x);\n");
  });
});

describe("Cycle 3: Compound bodies — multi-line formatting", () => {
  it("breaks and body across lines with trailing operator", async () => {
    expect(await format("allow(x) if a(x) and b(x)")).toBe("allow(x) if\n  a(x) and\n  b(x);\n");
  });

  it("breaks or body across lines with trailing operator", async () => {
    expect(await format("allow(x) if a(x) or b(x)")).toBe("allow(x) if\n  a(x) or\n  b(x);\n");
  });

  it("formats three-way and", async () => {
    expect(await format("allow(x) if a(x) and b(x) and c(x)")).toBe(
      "allow(x) if\n  a(x) and\n  b(x) and\n  c(x);\n",
    );
  });

  it("formats not inside compound body", async () => {
    expect(await format("allow(x) if has_role(x) and not banned(x)")).toBe(
      "allow(x) if\n  has_role(x) and\n  not banned(x);\n",
    );
  });

  it("formats parenthesized group in compound body", async () => {
    expect(await format("allow(x) if a(x) and (b(x) or c(x))")).toBe(
      "allow(x) if\n  a(x) and\n  (b(x) or c(x));\n",
    );
  });

  it("formats or with and precedence", async () => {
    expect(await format("a(x) if b(x) or c(x) and d(x)")).toBe(
      "a(x) if\n  b(x) or\n  c(x) and d(x);\n",
    );
  });

  it("formats comparison in compound body", async () => {
    expect(await format("allow(x) if budget(x, n) and n > 1000")).toBe(
      "allow(x) if\n  budget(x, n) and\n  n > 1000;\n",
    );
  });

  it("formats all comparison operators with spaces", async () => {
    expect(await format("check(x) if a(x,n) and n>=50 and n<=100")).toBe(
      "check(x) if\n  a(x, n) and\n  n >= 50 and\n  n <= 100;\n",
    );
  });
});

describe("Cycle 4: Multiple clauses, comments, blank lines", () => {
  it("keeps adjacent clauses together", async () => {
    expect(await format("allow(x)\nallow(y)")).toBe("allow(x);\nallow(y);\n");
  });

  it("preserves multiple blank lines between clauses", async () => {
    expect(await format("allow(x)\n\n\n\nallow(y)")).toBe("allow(x);\n\n\n\nallow(y);\n");
  });

  it("preserves comment between clauses", async () => {
    expect(await format("allow(x)\n// second rule\nallow(y)")).toBe(
      "allow(x);\n// second rule\nallow(y);\n",
    );
  });

  it("preserves comment at start of program", async () => {
    expect(await format("// header\nallow(x)")).toBe("// header\nallow(x);\n");
  });

  it("preserves inline comment after clause", async () => {
    expect(await format("allow(x) // admins only")).toBe("allow(x); // admins only\n");
  });

  it("formats comment-only program", async () => {
    expect(await format("// just a comment")).toBe("// just a comment\n");
  });

  it("formats empty program", async () => {
    expect(await format("")).toBe("");
  });

  it("formats whitespace-only program", async () => {
    expect(await format("   \n  \n  ")).toBe("");
  });
});

describe("Cycle 5: Comments inside rule bodies", () => {
  it("preserves leading comment before a clause in and chain", async () => {
    expect(await format("allow(x) if a(x) and\n// check b\nb(x)")).toBe(
      "allow(x) if\n  a(x) and\n  // check b\n  b(x);\n",
    );
  });

  it("preserves trailing inline comment on a clause in and chain", async () => {
    expect(await format("allow(x) if a(x) and // first\nb(x)")).toBe(
      "allow(x) if\n  a(x) and // first\n  b(x);\n",
    );
  });

  it("preserves comment between clauses in or chain", async () => {
    expect(await format("allow(x) if a(x) or\n// alternative\nb(x)")).toBe(
      "allow(x) if\n  a(x) or\n  // alternative\n  b(x);\n",
    );
  });

  it("preserves multiple comments in a body", async () => {
    expect(
      await format("allow(x) if\n  a(x) and // first\n  // second check\n  b(x) and\n  c(x)"),
    ).toBe("allow(x) if\n  a(x) and // first\n  // second check\n  b(x) and\n  c(x);\n");
  });

  it("is idempotent with body comments", async () => {
    const input = "allow(x) if\n  a(x) and // first\n  // check b\n  b(x);\n";
    const once = await format(input);
    const twice = await format(once);
    expect(twice).toBe(once);
  });
});

describe("Cycle 6: Parenthesized expressions", () => {
  it("preserves parentheses around compound expression in not", async () => {
    expect(await format("allow(x) if not (a(x) or b(x))")).toBe(
      "allow(x) if\n  not (a(x) or b(x));\n",
    );
  });

  it("preserves parentheses around single atom in not", async () => {
    expect(await format("allow(x) if not (a(x))")).toBe("allow(x) if\n  not (a(x));\n");
  });

  it("preserves redundant parentheses around body", async () => {
    expect(await format("allow(x) if (admin(x))")).toBe("allow(x) if\n  (admin(x));\n");
  });

  it("preserves parenthesized compound body", async () => {
    expect(await format("allow(x) if (a(x) and b(x))")).toBe("allow(x) if\n  (a(x) and b(x));\n");
  });

  it("formats not with parenthesized and", async () => {
    expect(await format("allow(x) if not (a(x) and b(x))")).toBe(
      "allow(x) if\n  not (a(x) and b(x));\n",
    );
  });

  it("formats double not with parenthesized group", async () => {
    expect(await format("allow(x) if not not (a(x) or b(x))")).toBe(
      "allow(x) if\n  not not (a(x) or b(x));\n",
    );
  });
});

describe("Cycle 7: Term edge cases", () => {
  it("formats identity with quoted value for special chars", async () => {
    expect(await format('admin(User:"alice.smith")')).toBe('admin(User:"alice.smith");\n');
  });

  it("preserves empty string argument", async () => {
    expect(await format('greet("")')).toBe('greet("");\n');
  });

  it("preserves string with escape sequences", async () => {
    expect(await format('greet("hello \\"world\\"")')).toBe('greet("hello \\"world\\"");\n');
  });

  it("hoists comments from inside argument lists to preceding line", async () => {
    expect(await format("allow(x, // comment\ny)")).toBe("// comment\nallow(x, y);\n");
  });

  it("hoists multiple comments from argument list", async () => {
    expect(await format("allow(x, // first\ny, // second\nz)")).toBe(
      "// first\n// second\nallow(x, y, z);\n",
    );
  });
});

describe("Cycle 8: Program-level edge cases", () => {
  it("preserves trailing comment after last clause", async () => {
    expect(await format("allow(x)\n// footer")).toBe("allow(x);\n// footer\n");
  });

  it("handles comment between label and predicate gracefully", async () => {
    // Comments between label and predicate are unusual but shouldn't crash
    const result = await format("my_label: // weird\nallow(x)");
    expect(result).toContain("allow(x)");
  });

  it("handles inline comment after semicolon", async () => {
    expect(await format("allow(x); // note")).toBe("allow(x); // note\n");
  });
});

describe("Idempotence", () => {
  const inputs = [
    "allow(x);",
    "allow(x) if\n  admin(x);",
    "allow(x) if\n  a(x) and\n  b(x);",
    "// comment\nallow(x);",
    "allow(x);\n\nallow(y);",
    'my_label: allow(User:alice, "view", doc: Document) if\n  has_role(User:alice);',
  ];

  for (const input of inputs) {
    it(`is idempotent: ${input.substring(0, 40)}...`, async () => {
      const once = await format(input);
      const twice = await format(once);
      expect(twice).toBe(once);
    });
  }
});

describe("fact declaration formatting", () => {
  it("preserves declaration types and comments alongside clauses", async () => {
    const source =
      "declare member( User, // actor\n Team) // input\nallow(x) if member(x, Team:eng)";
    const expected =
      "// actor\ndeclare member(User, Team); // input\nallow(x) if\n  member(x, Team:eng);\n";
    expect(await format(source)).toBe(expected);
    expect(await format(expected)).toBe(expected);
  });
});

describe("attribute access and declaration terms", () => {
  it("formats access and named declaration arguments without losing concrete terms or wildcard spellings", async () => {
    expect(
      await format(
        'declare has_attribute(user:User,"email",email:string); declare sample(User:marc,_,true); check(user) if approved(user . email) and user . age>=18;',
      ),
    ).toBe(
      'declare has_attribute(user: User, "email", email: string);\ndeclare sample(User:marc, _, true);\ncheck(user) if\n  approved(user.email) and\n  user.age >= 18;\n',
    );
  });
});

describe("program query formatting", () => {
  it("preserves wildcard arguments and qualifiers in program queries", async () => {
    const expected = "p(*)?;\np(x: *)?;\np(?x: *)?;\n";
    expect(await format("p(*)?; p(x:*)?; p(?x:*)?;")).toBe(expected);
    expect(await format(expected)).toBe(expected);
  });
  it("preserves labels, demand markers, anonymous terms, and query comments", async () => {
    expect(
      await format(
        "role(User:alice);\nall: role( person ) ? // all\ntriple( _, ? value : User, true )?;",
      ),
    ).toBe("role(User:alice);\nall: role(person)?; // all\ntriple(_, ?value: User, true)?;\n");
  });
});

describe("assertions and regular test scopes", () => {
  it("formats local clauses, queries, and commented predicate sets without losing statements", async () => {
    const source =
      'assert not p(?x)? contains {p(1), // expected\np(2),};\ntest "local" { declare p(int); p(1); q(x) if p(x); found:q(?x)?; assert q(x) equals {}; }';
    const expected =
      '// expected\nassert not p(?x)? contains { p(1), p(2) };\ntest "local" {\n  declare p(int);\n  p(1);\n  q(x) if\n    p(x);\n  found: q(?x)?;\n  assert q(x) equals {};\n}\n';
    expect(await format(source)).toBe(expected);
    expect(await format(expected)).toBe(expected);
  });
});

describe("fact transition formatting", () => {
  it("preserves mutation order and comments in root and test scopes", async () => {
    const source =
      'commit {p(1); // inserted\ndelete p(2);}\ndelete // remove\np(1);\ntest "local" {commit {} delete p(2);}';
    const expected =
      'commit {\n  p(1); // inserted\n  delete p(2);\n}\n// remove\ndelete p(1);\ntest "local" {\n  commit {\n  }\n  delete p(2);\n}\n';
    expect(await format(source)).toBe(expected);
    expect(await format(expected)).toBe(expected);
  });
});

it("preserves comments inside table mappings exactly once", async () => {
  const output = await format(
    '@database("sqlite")\n@table("users", // identifier\n "user-id": "text", "select": "text", "createdAt": "text")\ndeclare user(User, string, string);',
  );
  expect(output.match(/\/\/ identifier/g)).toHaveLength(1);
  expect(output).toContain("declare user(User, string, string);");
  expect(output).toContain('"user-id": "text"');
  expect(output).toContain('"select": "text"');
  expect(output).toContain('"createdAt": "text"');
  expect(await format(output)).toBe(output);
});

it("formats root directives in place and preserves their order on roundtrip", async () => {
  const source = 'authorize(1);\n@database("sqlite")\nauthorize(2);\n@profile ( "general" );';
  const formatted = await format(source);
  expect(formatted).toBe(
    'authorize(1);\n@database("sqlite")\nauthorize(2);\n@profile("general")\n',
  );
  expect(await format(formatted)).toBe(formatted);
});

it("round-trips wildcard arguments in heads and positive and negated body predicates", async () => {
  const source = "ok(x,_,_:Document) if p(x,_:int,_env:string) and not blocked( x , _ )";
  const expected =
    "ok(x, _, _: Document) if\n  p(x, _: int, _env: string) and\n  not blocked(x, _);\n";
  expect(await format(source)).toBe(expected);
  expect(await format(expected)).toBe(expected);
});

it("formats scalar statements and preserves their comments", async () => {
  const source = `declare $user : User ; // input
const $admin= User : alice ;
query { let $user = User : // binding
 bob ; }`;
  expect(await format(source)).toBe(`declare $user: User; // input
const $admin = User:alice;
query {
  // binding
  let $user = User:bob;
}
`);
});

it("formats row filters without changing grouping or quoted values", async () => {
  const source =
    '@table("documents", id: "varchar") @primary_key("id") @where(visible==true and(role!="a b" or "deleted-at"==null)) declare document(Document);';
  const formatted = await format(source);
  expect(formatted).toBe(
    '@table("documents", id: "varchar")\n@primary_key("id")\n@where(visible == true and (role != "a b" or "deleted-at" == null))\ndeclare document(Document);\n',
  );
  expect(await format(formatted)).toBe(formatted);
});

describe("vertical spacing", () => {
  const cases = [
    ["adjacent declarations", "declare a(X);\ndeclare b(Y);\n", "declare a(X);\ndeclare b(Y);\n"],
    ["one blank line", "p(1);\n\np(2);\n", "p(1);\n\np(2);\n"],
    ["multiple blank lines", "p(1);\n\n\n\np(2);\n", "p(1);\n\n\n\np(2);\n"],
    ["same-line statements", "p(1); p(2);", "p(1);\np(2);\n"],
    [
      "standalone comments",
      "p(1);\n\n// one\n\n\n// two\np(2);",
      "p(1);\n\n// one\n\n\n// two\np(2);\n",
    ],
    ...['test "t"', "query", "commit"].map((header) => [
      `${header} block`,
      `${header} {\np(1); // inline\n\n// comment\n\n\np(2);\n}`,
      `${header} {\n  p(1); // inline\n\n  // comment\n\n\n  p(2);\n}\n`,
    ]),
  ];
  it.each(cases)("preserves %s", async (_name, source, expected) => {
    const result = await format(source);
    expect(result).toBe(expected);
    expect(await format(result)).toBe(result);
  });
});

describe("verify formatting", () => {
  it("formats assumptions and conditional assertions idempotently", async () => {
    const source =
      'assume a=b if pair(a,b); verify "isolation" { assume (a=b or not member(a)) if pair(a,b); assert not allow(u:User,_, $now) if member(u) and not blocked(u); }';
    const expected = [
      "assume a = b if",
      "  pair(a, b);",
      'verify "isolation" {',
      "  assume (a = b or not member(a)) if",
      "    pair(a, b);",
      "  assert not allow(u: User, _, $now) if",
      "    member(u) and",
      "    not blocked(u);",
      "}",
      "",
    ].join("\n");
    expect(await format(source)).toBe(expected);
    expect(await format(expected)).toBe(expected);
  });
});

it("formats nested tags and delete patterns idempotently", async () => {
  const source = "@tag(#a,#b:1){p(1)#x;} commit{delete p(x:int) #a;delete #b:1;}";
  const result = await format(source);
  expect(result).toBe(
    "@tag(#a, #b:1) {\n  p(1) #x;\n}\ncommit {\n  delete p(x: int) #a;\n  delete #b:1;\n}\n",
  );
  expect(await format(result)).toBe(result);
});

it("preserves labels on declarations, invariants and nested operations", async () => {
  const source =
    '@context d: declare p(int); @data_invariant("why") a: assume not p(1); c: commit { i: p(1); r: delete #old; }';
  const text = await format(source);
  expect(text).toContain("d: declare p(int);");
  expect(text).toContain("a: assume not p(1);");
  expect(text).toContain("c: commit {\n  i: p(1);\n  r: delete #old;");
  expect(await format(text)).toBe(text);
});

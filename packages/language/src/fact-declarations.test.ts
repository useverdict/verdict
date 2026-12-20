import { describe, expect, it } from "vitest";
import {
  parseProgram,
  parseAndCompileProgramRules,
  parseAndCompileProgram,
  ProgramValidationError,
} from "./index.js";

describe("advisory fact declarations", () => {
  it("rejects the old declaration prefix while preserving contextual predicate names", () => {
    expect(parseProgram("fact member(User, Team);").ok).toBe(false);
    expect(
      parseAndCompileProgramRules("fact(User:alice); declare(User:bob);").map(
        (rule) => rule.head.name,
      ),
    ).toEqual(["fact", "declare"]);
  });
  it("normalizes documentation labels and concrete values without asserting facts", () => {
    const document = parseAndCompileProgram(`
      declare has_attribute(user: User, "email", email: string);
      declare has_attribute(subject: User, "email", address: string);
      declare has_attribute(User, "email", string);
      declare concrete(User:alice, 9223372036854775807, true);
      declare any(subject, _, *);
    `);
    expect(document.clauses).toEqual([]);
    expect(document.factDeclarations).toHaveLength(3);
    expect(document.factDeclarations[0]!.types).toMatchObject([
      { kind: "identity", type: "User", variableName: "user" },
      { kind: "literal", value: { kind: "constant", value: "email" } },
      { kind: "constant", valueType: "string", variableName: "email" },
    ]);
    expect(document.factDeclarations[1]!.types).toMatchObject([
      { kind: "literal", value: { kind: "identity", type: "User", id: "alice" } },
      { kind: "literal", value: { kind: "constant", value: 9223372036854775807n } },
      { kind: "literal", value: { kind: "constant", value: true } },
    ]);
    expect(document.factDeclarations[2]!.types.map((type) => type.kind)).toEqual([
      "any",
      "any",
      "any",
    ]);
  });

  it("rejects repeated documentation labels without changing rule variable equality", () => {
    expect(() => parseAndCompileProgramRules("declare pair(value, value);")).toThrow(
      /Repeated.*value/,
    );
    expect(() =>
      parseAndCompileProgramRules("declare known(User); pair(value, value) if known(value);"),
    ).not.toThrow();
  });
  it("parses alternative shapes without compiling them into rules", () => {
    const source = `
      declare member(User, Team);
      declare attr(Document, string, *);
      declare attr(Document, int, boolean);
      declare value(primitive);
      allow(actor) if member(actor, Team:eng);
      fact(User:alice);
    `;
    const parsed = parseProgram(source);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw parsed.error;
    expect(parsed.program).toMatchObject({
      factDeclarations: [
        {
          name: "member",
          types: [
            { kind: "identity", name: "User" },
            { kind: "identity", name: "Team" },
          ],
        },
        {
          name: "attr",
          types: [{ kind: "identity", name: "Document" }, { kind: "string" }, { kind: "any" }],
        },
        {
          name: "attr",
          types: [{ kind: "identity", name: "Document" }, { kind: "int" }, { kind: "boolean" }],
        },
        { name: "value", types: [{ kind: "primitive" }] },
      ],
    });
    expect(parseAndCompileProgramRules(source).map((rule) => rule.head.name)).toEqual([
      "allow",
      "fact",
    ]);
  });

  it.each(["declare p();", "declare p(User, User, User, User);"])(
    "rejects invalid declaration arity: %s",
    (source) => expect(() => parseAndCompileProgramRules(source)).toThrow(ProgramValidationError),
  );

  it.each(["declare p(number);", "declare p(x: number);"])(
    "rejects values and unsupported type hints: %s",
    (source) => expect(parseProgram(source).ok).toBe(false),
  );
});

describe("compiled policy document", () => {
  it("retains normalized alternative fact signatures and their source spans", () => {
    const source = `declare attr(Document, int, boolean);
declare attr(Document, string, *);
declare value(primitive);
allow(actor) if attr(actor, 1, true);`;
    const document = parseAndCompileProgram(source);
    const parsed = parseProgram(source);
    if (!parsed.ok) throw parsed.error;
    const rules = parseAndCompileProgramRules(source);
    expect(document.clauses[0]).toHaveProperty("provenance");
    expect(rules[0]).not.toHaveProperty("provenance");
    expect(rules).toEqual(document.clauses.map(({ head, body }) => ({ head, body })));
    expect(document.factDeclarations).toEqual([
      {
        name: "attr",
        arity: 3,
        types: [
          {
            kind: "identity",
            type: "Document",
            span: parsed.program.factDeclarations[0]!.types[0]!.span,
          },
          {
            kind: "constant",
            valueType: "number",
            span: parsed.program.factDeclarations[0]!.types[1]!.span,
          },
          {
            kind: "constant",
            valueType: "boolean",
            span: parsed.program.factDeclarations[0]!.types[2]!.span,
          },
        ],
        span: parsed.program.factDeclarations[0]!.span,
      },
      {
        name: "attr",
        arity: 3,
        types: [
          {
            kind: "identity",
            type: "Document",
            span: parsed.program.factDeclarations[1]!.types[0]!.span,
          },
          {
            kind: "constant",
            valueType: "string",
            span: parsed.program.factDeclarations[1]!.types[1]!.span,
          },
          { kind: "any", span: parsed.program.factDeclarations[1]!.types[2]!.span },
        ],
        span: parsed.program.factDeclarations[1]!.span,
      },
      {
        name: "value",
        arity: 1,
        types: [{ kind: "primitive", span: parsed.program.factDeclarations[2]!.types[0]!.span }],
        span: parsed.program.factDeclarations[2]!.span,
      },
    ]);
  });
});

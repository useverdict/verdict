# `@useverdict/language`

Lexer, parser, AST, static validator, and table-mapping compiler for [Verdict](https://github.com/useverdict/verdict#readme) programs and scripts.

Verdict is a typed, Datalog-based logic programming language with support for rules, negation, comparisons, fact updates, queries, and inline tests. A program declares facts, rules, and optional table mappings for an application to query. A script can also execute top-level queries, assertions, and fact updates. Both can contain inline tests.

A file without a database directive uses its own facts and rules. Use bare `declare` statements to describe the types and arity of facts defined in the file. Every predicate used in a rule body needs a matching declaration, fact, or rule head.

Start a SQL-backed program with `@database("postgres")` or `@database("sqlite")`. Use `@table(...)` for database facts and `@context` for request facts. A program can also receive table mappings from its host application.

## Installation

```sh
npm install @useverdict/language
```

## Usage

```ts
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";

const source = `
  @database("postgres")
  @table("org_memberships", user_id: "uuid", org_id: "uuid")
  declare member_of(User, Organization);

  allow(user: User, "read", org: Organization) if
    member_of(user, org);
`;

const program = parseAndCompileProgram(source, { profile: "authorization" });
const sources = createFactSources(program);

console.log(program.clauses.length, sources);
```

## Validation settings for tools

```verdict
// @verdict:validate mode=script profile=general strict_arity=warn
```

The editor and `verdict validate` use this comment to select validation settings. Without an explicit mode, a file with `@database(...)` is a program. Other files with top-level queries, assertions, query blocks, or fact updates are scripts. Everything else is a program, including files with imperative statements inside tests only.

Programs default to the `authorization` profile and scripts default to `general`. You can also set these options in the comment.

- `negation=fact_only` requires `not` in a rule to apply directly to one set of facts with no rules defining it. It rejects negated comparisons and compound expressions. Two adjacent uses of `not` cancel each other out. `negation=unrestricted` skips this extra restriction and still checks the language's usual rules for negation.
- `strict_arity=warn` warns when the same name is used with different supported numbers of arguments. For example, Verdict treats `member(user)` and `member(user, team)` as separate predicates. `strict_arity=off` suppresses this warning.

Host options take precedence over comment settings. Execution through `createClient` or the script runner ignores validation comments.

## Main exports

- **Parsing and compilation:** `parseProgram` returns the same AST type for declarative programs and runnable scripts. `compileProgram` validates a declarative program and compiles its rules and table mappings. Use `parseAndCompileProgram` to compile from source or `parseAndCompileProgramRules` to return just the compiled clauses. `compileScript` validates and compiles a parsed script. Use `validateScript` to collect validation errors or `parseAndCompileScript` to parse and compile from source.
- **Table mappings:** `createFactSources` returns the sources declared by a program. Pass `{ sourceProvenance: true }` with program source to include mapping positions. Compiled programs also expose `contextDeclarations` for request facts.
- **Tooling validation:** `resolveValidationOptions` returns the effective mode, profile, and diagnostic settings. `validateForTooling` validates a parsed file using those settings.
- **Validation and warnings:** `validateProgramDeclarations`, `validateProgramFacts`, `validateProgramNegation`, `validateProgramProfiles`, `validateProgramWarnings`, `composeAuthorizationRules`, `validateAuthorizationSources`, `validateAuthorizationContextFacts`.
- **Errors:** `LexError`, `ParseError`, `CompileError`, `ProgramValidationError`.

## License

Apache-2.0

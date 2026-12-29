# `@useverdict/language`

Lexer, parser, AST, static validator, and table-mapping compiler for [Verdict](https://github.com/useverdict/verdict#readme) programs and scripts.

Verdict is a typed, Datalog-based logic programming language with support for rules, negation, comparisons, fact updates, queries, and inline tests. A program declares facts, rules, and optional table mappings for an application to query. A script can also execute top-level queries, assertions, and fact updates. Both can contain inline tests.

A file without a database directive uses its own facts and rules. Use bare `declare` statements to describe the types and arity of facts defined in the file. Every predicate used in a rule body needs a matching declaration, fact, or rule head.

Use `_` as a whole argument in a rule head or body predicate. In a head, `_` accepts the value supplied by a concrete check; in a body, each wildcard matches independently (and requires a non-NULL value for a mapped column). A qualifier such as `_: Document` or `_: string` restricts the wildcard to that type. Comparisons and attribute access require named variables or concrete values.

An underscore-prefixed name such as `_resource` marks an intentionally unused argument for the editor and CLI while keeping ordinary variable semantics. `verdict validate` suppresses `singleton-variable` and `unsafe-head-variable` for `_`, `_: Type`, and single-use `_`-prefixed variables, and emits `used-underscore-variable` when a `_`-prefixed variable is repeated or used in a comparison or attribute access.

Start a SQL-backed program with `@database("postgres")` or `@database("sqlite")`. Use `@table(...)` for database facts and `@context` for request facts. A program can also receive table mappings from its host application.

Add an optional `@profile("authorization")` or `@profile("general")` header before declarations to set the file's validation and execution profile. When combined with `@database(...)`, either header can come first.

## Declare a primary key

Use `@primary_key("column")` after `@table` to identify the single physical column that uniquely identifies each row. The column must appear in the mapping. Place the annotation once, before or after `@where`. The annotation asserts a database constraint. PostgreSQL SQL inlining uses it to read a matching resource row directly.

## Filter table rows

Add one `@where(...)` after a table mapping to select the rows that supply facts.

```verdict
@database("postgres")
const $excluded = "private";
@table("documents", id: "varchar")
@where(deleted_at == null and (visibility == null or visibility != $excluded))
declare document(Document);
```

Compare a column with `null`, a string, a boolean, an integer, or a scalar `const` using `==` or `!=`. Quote column names such as `"deleted-at"`. A comparison with a non-null value excludes null rows. The `and` operator binds more tightly than `or`.

`createFactSources` resolves constants and includes the filter in the mapping’s `where` field. Runtime variables cannot appear in filters. Inline tests supply facts directly and do not evaluate database filters.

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
@profile("authorization")
// @verdict:validate mode=script strict_arity=warn
```

Use `@profile("authorization")` or `@profile("general")` as a file header before declarations (in either order with `@database(...)`) to set the profile across editor tooling, `verdict validate`, `createClient`, and the script runner. If a host option or CLI `--profile` flag disagrees with an explicit `@profile(...)` header, validation fails with `profile-mismatch`.

The editor and `verdict validate` also read `// @verdict:validate` comments for tooling settings (`mode`, `negation`, and `strict_arity`). Without an explicit mode, a file with `@database(...)` is a program. Other files with top-level queries, assertions, query blocks, or fact updates are scripts. Everything else is a program, including files with imperative statements inside tests only.

Without an `@profile(...)` header, an explicit host option or CLI `--profile` flag sets the profile. Otherwise, mode detection selects the default profile: `authorization` for declarative programs and headerless inline-test files, and `general` for scripts with top-level imperative statements and no `@database(...)`.

You can also set these options in a `// @verdict:validate` comment:

- `negation=fact_only` requires `not` in a rule to apply directly to one set of facts with no rules defining it. It rejects negated comparisons and compound expressions. Two adjacent uses of `not` cancel each other out. `negation=unrestricted` skips this extra restriction and still checks the language's usual rules for negation.
- `strict_arity=warn` warns when the same name is used with different supported numbers of arguments. For example, Verdict treats `member(user)` and `member(user, team)` as separate predicates. `strict_arity=off` suppresses this warning.

## Main exports

- **Parsing and compilation:** `parseProgram` returns the same AST type for declarative programs and runnable scripts. `compileProgram` validates a declarative program and compiles its rules and table mappings. Use `parseAndCompileProgram` to compile from source or `parseAndCompileProgramRules` to return just the compiled clauses. `compileScript` validates and compiles a parsed script. Use `validateScript` to collect validation errors or `parseAndCompileScript` to parse and compile from source.
- **Table mappings:** `createFactSources` returns the sources declared by a program. Pass `{ sourceProvenance: true }` with program source to include mapping positions. Compiled programs also expose `contextDeclarations` for request facts.
- **Tooling validation:** `resolveValidationOptions` returns the effective mode, profile, and diagnostic settings. `validateForTooling` validates a parsed file using those settings.
- **Validation and warnings:** `validateProgramDeclarations`, `validateProgramFacts`, `validateProgramNegation`, `validateProgramProfiles`, `validateProgramWarnings`, `composeAuthorizationRules`, `validateAuthorizationSources`, `validateAuthorizationContextFacts`.
- **Errors:** `LexError`, `ParseError`, `CompileError`, `ProgramValidationError`.

## License

Apache-2.0

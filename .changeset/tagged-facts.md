---
"@useverdict/engine": minor
"@useverdict/postgres": minor
"@useverdict/verdict": patch
"@useverdict/language": minor
"@useverdict/runtime": minor
"@useverdict/fmt": minor
"@useverdict/tree-sitter": minor
---

Use `#key` and `#key:value` on facts and rules, or apply tags to a group with nested `@tag` blocks. The parser and formatter support these tags, pattern deletes and tag-only deletes. Language validation now accepts a host mode for checking database mappings and script statements.

In scripts and tests, `delete #sync;` removes that tag across all facts. A fact stays visible while another tag or an untagged insert owns it. Bare facts remain removable. All tags are mutable by default, including `#policy` and `#program`. To protect root facts and rules tagged `#_program`, pass `protectedTags: ["_program"]` to `runSource` or `runProgram`. With protection enabled, mutation tags cannot start with an underscore or match a protected tag.

Use `<`, `<=`, `>`, and `>=` in `@where` filters and the engine’s `WhereExpr` type to compare integers and strings. Managed and test modes retain context declarations and omit physical table mappings. Set `ignoreDatabaseDirectives: true` to accept database directives in managed mode.

Label declarations, assumptions, verification blocks, tests, and script operations with `name:`. Use `@data_invariant` before a root assumption to validate its fact signatures and include its canonical rule in `describeProgram`.

Each `delete` accepts at most one tag. A tag-only delete removes that tag from facts and rules. A rule stays active while it has another owner.

Use `ProgramFactSource`, `ProgramPreparation`, and `PostgresProgramEvaluator` for program inputs and evaluation. The corresponding `Policy` names remain available as deprecated aliases.

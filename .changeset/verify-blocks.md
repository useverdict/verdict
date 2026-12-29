---
"@useverdict/language": minor
"@useverdict/verify": minor
"@useverdict/cli": minor
"@useverdict/fmt": minor
"@useverdict/lsp": minor
"@useverdict/tree-sitter": minor
---

Renamed `invariant "..." { ... }` blocks to `verify "..." { ... }` across the Verdict language, verifier, CLI, formatter, LSP, and tree-sitter grammar, and enabled top-level `assume` statements by default without a validation pragma.

- **`@useverdict/language`**: Replaced `invariant` block syntax with `verify` (kept contextual so predicates and labels named `verify` remain valid), renamed `InvariantBlockNode` / `InvariantStatement` / `ProgramNode.invariants` to `VerifyBlockNode` / `VerifyStatement` / `ProgramNode.verifications`, renamed the `empty-invariant` diagnostic code to `empty-verify`, and removed `top-level-assumption`, `TopLevelAssumptionsValidation`, `ProgramValidationOptions.topLevelAssumptions`, and the `top_level_assumptions` comment directive.
- **`@useverdict/verify`**: Renamed `InvariantResult` to `VerifyResult` and `VerificationReport.invariants` to `VerificationReport.verifications`.
- **`@useverdict/cli`**: Updated `verdict test` human-readable output and `--json` schema from `invariants` to `verifications`.
- **`@useverdict/tree-sitter` and `@useverdict/fmt`**: Renamed `invariant_block` / `invariant_assertion` grammar rules to `verify_block` / `verify_assertion` and updated highlighting and formatter output.
- **`@useverdict/lsp`**: Updated semantic diagnostics for `verify_block` and added hover documentation on top-level `assume` keywords noting that file-scoped assumptions apply only to `verify` blocks and `verdict diff` and are not enforced at runtime.

**Breaking change in 0.x.** Rename `invariant "..." { ... }` blocks to `verify "..." { ... }` in `.vd` files, remove any `// @verdict:validate top_level_assumptions=...` pragmas, and update programmatic TypeScript or `verdict test --json` consumers from `invariants` / `InvariantResult` to `verifications` / `VerifyResult`.

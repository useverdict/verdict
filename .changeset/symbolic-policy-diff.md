---
"@useverdict/verify": minor
"@useverdict/cli": minor
---

Added symbolic policy refactor equivalence checking (`diffPrograms`, `diffSources`, and `verdict diff`):

- **`@useverdict/verify`**: Added `diffPrograms` and `diffSources` (along with `DiffOptions`, `DiffReport`, `DiffStatus`, `PredicateDiffResult`, `DiffDirectionResult`, `DiffCounterexample`, and `ImplicatedRule`) to compare two versions of a Verdict policy or program across all valid fact states. Reports whether target predicates are equivalent or surfaces widened and narrowed counterexamples with minimized facts, implicated rules from each side, and ready-to-paste regression `test` blocks.
- **`@useverdict/cli`**: Added `verdict diff <base> <head>` to compare two `.vd` files (or a git revision against a working file via `--git`) for behavioral equivalence, with `--predicate`, `--recursion-bound`, and `--json` options.

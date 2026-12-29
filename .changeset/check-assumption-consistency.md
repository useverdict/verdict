---
"@useverdict/verify": patch
"@useverdict/cli": patch
"@useverdict/lsp": patch
---

Check assumption consistency before verifying assertions or comparing policies. Contradictory assumptions fail verification and prevent `verdict diff` from reporting equivalence. Both commands report solver uncertainty as `unknown`. The language server flags contradictory assumptions on the affected `verify` block.

---
"@useverdict/engine": patch
---

Fixed lexical branch scopes when specializing recursive authorization policies with disjunctive rules by retaining the original plan when a magic guard would require lifting a branch-local prefix.

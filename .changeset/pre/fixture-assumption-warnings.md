---
"@useverdict/runtime": minor
"@useverdict/cli": minor
---

Report a warning when an inline test fixture violates a top-level verification `assume`. Each test reports an assumption at most once, including violations during fact or scalar changes. The CLI shows the source location and includes a `warnings` array in each JSON test result. Warnings preserve the test outcome and exit status.

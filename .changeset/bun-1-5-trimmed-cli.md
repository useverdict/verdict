---
"@useverdict/cli": patch
---

Changed standalone CLI packaging to Bun 1.5 with `--trim`, reducing binary size and startup latency, and replaced the runtime Ajv config validator with a handwritten validator.

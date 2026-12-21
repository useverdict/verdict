---
"@useverdict/postgres": patch
---

Fixed correlated PostgreSQL authorization fragments to evaluate each outer row independently, including recursive policies that use correlated execution when a semi-join is unavailable.

---
"@useverdict/sqlite": patch
---

Preserve `@table` source metadata, including `@primary_key`, in SQLite source definitions so generated authorization queries can reuse an outer table row instead of adding a redundant self-join.

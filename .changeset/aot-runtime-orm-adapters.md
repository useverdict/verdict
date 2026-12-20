---
"@useverdict/postgres": minor
"@useverdict/verdict": minor
---

Added the compiler-free `@useverdict/verdict/aot` runtime for ahead-of-time generated clients (including single-chunk stateless `filter` execution, 64-bit integer decoding modes, and `verifyTables()`) and optional-peer PostgreSQL ORM adapters at `@useverdict/postgres/drizzle` (`verdictDrizzle`), `@useverdict/postgres/kysely` (`verdictKysely`), and `@useverdict/postgres/prisma` (`verdictPrisma`).

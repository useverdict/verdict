# `@useverdict/engine`

Declarative logic-to-SQL compiler and evaluation runtime that powers [Verdict](https://github.com/useverdict/verdict#readme).

> Most application developers should start with [`@useverdict/verdict`](https://github.com/useverdict/verdict/tree/main/packages/verdict#readme) alongside [`@useverdict/postgres`](https://github.com/useverdict/verdict/tree/main/packages/postgres#readme) or [`@useverdict/sqlite`](https://github.com/useverdict/verdict/tree/main/packages/sqlite#readme). Use `@useverdict/engine` directly if you are building custom database backends, inspecting compiler stages, or driving the compiler from programmatic ASTs.

## Installation

```sh
npm install @useverdict/engine
```

## Entrypoints

| Entrypoint                    | Purpose                                                                                                                                                                   |
| :---------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@useverdict/engine`          | Core AST types (`Rule`, `Query`, `Fact`, `Term`), `createEngine`, `Backend` contracts, `FactSource` table mappings, and `createSqliteEngine` / `createSqliteEngineAsync`. |
| `@useverdict/engine/sqlite`   | `NodeSqliteAdapter` wrapping Node.js `node:sqlite` (`DatabaseSync`) for the engine's built-in SQLite store.                                                               |
| `@useverdict/engine/internal` | Unstable compiler-stage primitives (`compileProgram`, `createSqlPreparationStages`, `createPreparedRuntime`, `compileSqlComposition`) used by backend packages.           |

## Compiler pipeline

`@useverdict/engine` is a domain-agnostic Datalog-to-SQL compiler and evaluation core. While authorization is Verdict's primary workload, the engine compiles any Verdict program into single-statement parameterized SQL plans:

1. **Program capture and dependency analysis:** Partitions static facts, indexes rule heads, and checks rule safety.
2. **Goal-directed specialization:** Propagates bound constants and types, prunes unreachable branches, normalizes equalities, and orders joins for index selectivity.
3. **Relational transformations:** Factors shared relation probes, flattens implication chains, and decomposes linear recursion into `WITH RECURSIVE` plans.
4. **Physical SQL lowering and proof decoding:** Emits backend-specific SQL and decodes boolean decisions, variable bindings, or supporting proofs.

## License

Apache-2.0

---
"@useverdict/cli": minor
---

Replaced `verdict generate catalog` and `verdict generate sdk` with `verdict generate` (`--config`, `--check`, `--allow-warnings`, `--target`, `--skip`) driven by `verdict.gen.yaml` v1, adding TypeScript ahead-of-time client and `fake.gen.ts` generation (`typescript:`), static SQL template expansion (`sql:`), JSON catalog generation (`catalog:`), and `go tool verdict-gen` delegation (`go:`). Migrate CLI scripts from `verdict generate catalog policy.vd --output verdict.catalog.json` to `verdict.gen.yaml` (`catalog: ./verdict.catalog.json`) with `verdict generate` and `verdict generate --check`.

# `@useverdict/cli`

Command-line tooling for authoring, validating, formatting, testing, and running [Verdict](https://github.com/useverdict/verdict#readme) programs and scripts.

## Installation

Install `verdict` with Homebrew or the shell installer (macOS Apple Silicon, Linux x64, and Linux arm64):

```sh
# Homebrew
brew install useverdict/tap/verdict

# Shell installer (installs to ~/.local/bin by default)
curl -fsSL https://useverdict.dev/install.sh | sh
```

The shell installer supports `VERDICT_VERSION` to pin a specific version (for example `VERDICT_VERSION=0.1.1`) and `VERDICT_INSTALL_DIR` to choose the target directory.

To install as a project dependency with npm (requires Node.js 24 or later):

```sh
npm install -D @useverdict/cli
```

## Commands

| Command                           | Purpose                                                                               |
| :-------------------------------- | :------------------------------------------------------------------------------------ |
| `verdict validate [file]`         | Check syntax, semantic validity, and static lint warnings (defaults to `policy.vd`).  |
| `verdict test <file>`             | Execute inline `test "..." { ... }` blocks in an isolated in-memory runtime.          |
| `verdict run <file>`              | Execute a Verdict script locally.                                                     |
| `verdict fmt [files...]`          | Format `.vd` files (reads stdin by default; supports `--write` / `-w` and `--check`). |
| `verdict generate catalog <file>` | Extract `@table(...)` declarations into a JSON array of table and column mappings.    |
| `verdict lsp --stdio`             | Start the Verdict Language Server over stdio for editor integrations.                 |
| `verdict commands`                | List available CLI commands.                                                          |
| `verdict describe <command>`      | Inspect a command's arguments, schemas, effects, and examples.                        |
| `verdict search <query>`          | Search CLI commands by intent.                                                        |

## Common workflows

```sh
# Validate, format-check, and test in CI
verdict fmt --check policy.vd
verdict validate policy.vd --json
verdict test script.vd --json

# Generate or verify a table-mapping catalog
verdict generate catalog policy.vd --output verdict.catalog.json
verdict generate catalog policy.vd --check verdict.catalog.json
```

`verdict.catalog.json` contains the table and column mappings declared in the program, with line and column numbers for each mapping. Pass the JSON array as `sources` when configuring PostgreSQL or SQLite. Regenerate the file after changing the mappings or moving their declarations.

Use `verdict validate file.vd --mode script --profile general` to set validation options from the command line. `--profile` selects the profile for files without an `@profile(...)` header, and fails with `profile-mismatch` when it conflicts with an explicit `@profile(...)` header. When flags are omitted, validation uses the same [directives and defaults](../language/README.md#validation-settings-for-tools) as the editor. `verdict run`, `verdict test`, `vdrt`, and `createClient` also honor `@profile(...)` headers and report `profile-mismatch` when a caller requests a conflicting profile.

Validation output includes the resolved mode and profile. With `--json`, `modeSource` and `profileSource` report how the corresponding setting was chosen. Values are `flag` for a CLI flag, `directive` for an `@profile(...)` header (`profileSource`) or a `// @verdict:validate mode=...` comment (`modeSource`), and `detected` for an inferred setting. All four fields are `null` if the file could not be read or parsed.

Lint warnings fail validation by default. Pass `--allow-warnings` to report lint warnings with exit status `0`, or `--skip-warnings` to omit them. When `--mode` overrides a different value in a `// @verdict:validate mode=...` comment, the CLI reports an operational warning on stderr or in the JSON `warnings` array. Operational warnings leave validation and the exit status unchanged.

## License

Apache-2.0

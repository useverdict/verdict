# `@useverdict/lsp`

Language Server Protocol (LSP) server and static linter for [Verdict](https://github.com/useverdict/verdict#readme) programs and scripts.

## Installation

```sh
npm install @useverdict/lsp
```

## Editor / stdio server

Run the `verdict-lsp` binary (or `verdict lsp --stdio` via [`@useverdict/cli`](https://github.com/useverdict/verdict/tree/main/packages/cli#readme)) from any editor with LSP support, or start the server programmatically:

```ts
import { startServer, resolveDefaultParserPaths } from "@useverdict/lsp/server";

startServer({
  parserPaths: resolveDefaultParserPaths(),
  stdio: true,
});
```

## Static lint warnings (`@useverdict/lsp/lint`)

```ts
import { lintProgramWarnings } from "@useverdict/lsp/lint";

const warnings = await lintProgramWarnings(`
  allow(user, "read", doc) if
    is_owner(user, doc) and
    unused_var = 1;
`);
console.log(warnings);
```

## License

Apache-2.0

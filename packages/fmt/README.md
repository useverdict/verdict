# `@useverdict/fmt`

Canonical code formatter for [Verdict](https://github.com/useverdict/verdict#readme) programs and scripts, powered by [`@useverdict/tree-sitter`](https://github.com/useverdict/verdict/tree/main/packages/tree-sitter#readme).

## Installation

```sh
npm install @useverdict/fmt
```

## Programmatic usage

```ts
import { format } from "@useverdict/fmt";

const formatted = await format('allow(user:User,"read",doc:Document)if is_owner(user,doc);');
console.log(formatted);
```

## CLI binary

`@useverdict/fmt` provides the `verdict-fmt` binary (also available via `verdict fmt` in [`@useverdict/cli`](https://github.com/useverdict/verdict/tree/main/packages/cli#readme)):

```sh
verdict-fmt policy.vd
verdict-fmt --write policy.vd
verdict-fmt --check policy.vd
```

## Browser usage

Import `formatTree` from `@useverdict/fmt/browser` to format a Verdict tree parsed with web-tree-sitter:

```ts
import { formatTree } from "@useverdict/fmt/browser";

const formatted = formatTree(tree);
```

## License

Apache-2.0

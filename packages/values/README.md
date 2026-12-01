# `@useverdict/values`

Shared signed 64-bit integer normalization and JSON serialization helpers used across [Verdict](https://github.com/useverdict/verdict#readme) packages.

## Installation

```sh
npm install @useverdict/values
```

## Usage

```ts
import { normalizeInteger, parseInt64, parseValues, stringifyValues } from "@useverdict/values";

// Safe integers stay numbers; values outside Number.MIN/MAX_SAFE_INTEGER stay bigints.
const small = normalizeInteger(42n); // 42
const large = parseInt64("9223372036854775807"); // 9223372036854775807n

// Round-trip signed 64-bit integers cleanly through JSON.
const json = stringifyValues({ id: large }); // '{"id":{"type":"int64","value":"9223372036854775807"}}'
const parsed = parseValues(json); // { id: 9223372036854775807n }
```

## License

Apache-2.0

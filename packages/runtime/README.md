# `@useverdict/runtime`

In-memory execution runtime and `vdrt` script runner for [Verdict](https://github.com/useverdict/verdict#readme) scripts and inline tests.

Run Verdict as a self-contained logic scripting language to evaluate rules, queries, fact updates, assertions, and inline `test` blocks with no external database setup.

## Installation

```sh
npm install @useverdict/runtime
```

Requires Node.js 24 or later.

## Usage (`@useverdict/runtime/node`)

`@useverdict/runtime/node` compiles and runs Verdict source against an ephemeral `node:sqlite` store:

```ts
import { runSource, testSource } from "@useverdict/runtime/node";

const report = testSource(`
  @profile("authorization")
  declare is_owner(User, Document);
  allow(u: User, "read", d: Document) if is_owner(u, d);

  test "owner access and revocation" {
    is_owner(User:alice, Document:handbook);
    assert authorize(User:alice, "read", Document:handbook);

    delete is_owner(User:alice, Document:handbook);
    assert not authorize(User:alice, "read", Document:handbook);
  }
`);

console.log(report.passed); // true
```

Files can declare `@profile("authorization")` or `@profile("general")` at the top. In authorization mode, `authorize(actor, action, resource)` (including `assert authorize(...)`) evaluates `allow` rules with `deny` precedence.

Use `runSource(source, options?)` to execute top-level queries, assertions, and fact transitions. Both `runSource(source, { profile })` and `testSource(source, { profile })` accept an optional `profile` setting (`"authorization"` or `"general"`), which must agree with any `@profile(...)` header in the source (`profile-mismatch` otherwise). For custom storage or non-Node host environments, import `executeProgram` and `executeTests` from `@useverdict/runtime`.

## CLI binary

Use `vdrt` to run scripts and inline tests. Save this example as `script.vd`. The `commit` adds a fact before the `query` block runs. The question mark before `count` asks Verdict to include that value in the results.

```verdict
commit {
  seats(4);
}

inventory: query {
  available: seats(?count)?;
}
```

```sh
npx vdrt script.vd
```

The command prints this JSON.

```json
{ "results": [{ "label": "inventory.available", "bindings": [{ "count": 4 }] }] }
```

Use `npx vdrt test script.vd` to run inline tests.

## License

Apache-2.0

import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { builtinModules } from "node:module";
import assert from "node:assert/strict";
const root = resolve(import.meta.dirname, "..");
const current = JSON.parse(readFileSync("package.json", "utf8"));
const temp = mkdtempSync(join(tmpdir(), "verdict-consumer-"));
const run = (cmd, args, cwd = temp) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
try {
  const names = [
    "values",
    "engine",
    "language",
    "verify",
    "sqlite",
    "postgres",
    "verdict",
    "runtime",
    "fmt",
    "lsp",
    "tree-sitter",
    "cli",
  ];
  const dependencies = {};
  for (const name of names) {
    const dir = join(root, "packages", name);
    run("pnpm", ["pack", "--pack-destination", temp], dir);
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    dependencies[manifest.name] =
      "file:" +
      join(
        temp,
        readdirSync(temp).find(
          (file) => file.startsWith("useverdict-" + name + "-") && file.endsWith(".tgz"),
        ),
      );
  }
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      pnpm: { overrides: dependencies },
      dependencies,
    }),
  );
  writeFileSync(join(temp, "pnpm-workspace.yaml"), JSON.stringify({ overrides: dependencies }));
  run("pnpm", ["install", "--ignore-scripts", "--no-frozen-lockfile"]);
  const exports = Object.entries(current.exports ?? {});
  const optionalPeerSubpaths =
    current.name === "@useverdict/postgres" ? new Set(["./drizzle", "./kysely"]) : new Set();
  const checkExports = (exportEntries) => {
    for (const ext of ["mjs", "cjs", "mts", "cts"]) {
      const entries = exportEntries
        .filter(
          ([, entry]) =>
            typeof entry !== "string" && (!(ext === "cjs" || ext === "cts") || entry.require),
        )
        .map(([key]) => current.name + (key === "." ? "" : key.slice(1)));
      const source = entries
        .map((entry, i) =>
          ext === "cjs"
            ? `require(${JSON.stringify(entry)});`
            : `import * as e${i} from ${JSON.stringify(entry)}; void e${i};`,
        )
        .join("\n");
      const file = join(temp, "consumer." + ext);
      writeFileSync(file, source);
      if (ext.endsWith("js")) run(process.execPath, [file]);
      else
        run(
          "pnpm",
          [
            "exec",
            "tsc",
            "--noEmit",
            "--strict",
            "--skipLibCheck",
            "--target",
            "es2022",
            "--module",
            "nodenext",
            "--moduleResolution",
            "nodenext",
            file,
          ],
          root,
        );
    }
  };
  // Phase 1: verify all exports that do not require optional runtime peers.
  checkExports(exports.filter(([key]) => !optionalPeerSubpaths.has(key)));
  writeFileSync(
    join(temp, "smoke.mjs"),
    `import assert from 'node:assert/strict';
 import {normalizeInteger} from '@useverdict/values';
 import {parseProgram} from '@useverdict/language';
 import {createSqliteEngine} from '@useverdict/engine';
 import {NodeSqliteAdapter} from '@useverdict/engine/sqlite';
 import {DatabaseSync} from 'node:sqlite';
 import {createNodeSqliteAdapter} from '@useverdict/sqlite/node';
 import {createPostgresBackend,createNodePostgresAdapter,createPostgresSqlCompiler} from '@useverdict/postgres';
 import {createClient,createPostgresSqlCompiler as sdkCompiler,identity} from '@useverdict/verdict';
 assert.equal(createPostgresBackend({sources:[],adapter:createNodePostgresAdapter()}).capabilities.facts,'read-only');
 assert.equal(sdkCompiler,createPostgresSqlCompiler);
 assert.equal(identity('User','alice').kind,'identity');
 const compiler=createClient({program:'@database("postgres") ready(true);',profile:'general',backend:sdkCompiler({sources:[]})});
 const compiled=compiler.compile({name:'ready',terms:[{kind:'constant',value:true}]},{result:'proof'});
 assert.equal(compiled.result,'proof');
 assert.equal(compiled.statements.length,1);
 const db=new DatabaseSync(':memory:');
 try {assert.equal(createNodeSqliteAdapter(db).query('SELECT 1 AS value')[0].value,1);} finally {db.close();}
 const adapter=new NodeSqliteAdapter();
 try {const engine=createSqliteEngine({adapter}); const fact={name:'allowed',terms:[{kind:'constant',value:true}]};engine.store.insert(fact);assert.equal(engine.createProgram({rules:[]}).check(fact),true);}finally{adapter.close();}
 import {runSource} from '@useverdict/runtime/node';
 import {format} from '@useverdict/fmt';
 import {formatTree} from '@useverdict/fmt/browser';
 import {lintProgramWarnings} from '@useverdict/lsp/lint';
 import {createRequire} from 'node:module';
 import {readFileSync} from 'node:fs';
 const require=createRequire(import.meta.url);
 assert.equal(typeof formatTree,'function');
 const highlights=readFileSync(require.resolve('@useverdict/tree-sitter/highlights'),'utf8');
 assert.match(highlights,/"verify"/); assert.match(highlights,/"assume"/);
 assert.ok(await WebAssembly.compile(readFileSync(require.resolve('@useverdict/tree-sitter/wasm'))));
 assert.ok(runSource('allowed(true);'));
 assert.match(await format('allowed(true);'),/allowed/);
 assert.deepEqual(await lintProgramWarnings('declare member(User);'),[]);
 assert.equal(normalizeInteger(1n),1); assert.ok(parseProgram('allowed(true);').ok); assert.ok(parseProgram('allowed(x)?;').ok);
 `,
  );
  run(process.execPath, ["smoke.mjs"]);
  if (current.name === "@useverdict/tree-sitter") {
    const metadata = JSON.parse(
      readFileSync(join(temp, "node_modules/@useverdict/tree-sitter/tree-sitter.json"), "utf8"),
    );
    assert.equal(
      metadata.grammars.find((grammar) => grammar.name === "verdict")?.highlights,
      "queries/highlights.scm",
    );
  }
  if (current.name === "@useverdict/fmt") {
    const visited = new Set();
    const builtins = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));
    const visit = (file) => {
      if (visited.has(file)) return;
      visited.add(file);
      const source = readFileSync(file, "utf8");
      const imports =
        /(?:\b(?:import|export)\s+(?:[^"']*?\s+from\s*)?|\b(?:import|require)\s*\(\s*)["']([^"']+)["']/g;
      for (const match of source.matchAll(imports)) {
        const specifier = match[1];
        assert.ok(
          !specifier.startsWith("node:") && !builtins.has(specifier),
          `${file} imports Node builtin ${specifier}`,
        );
        if (specifier.startsWith(".")) visit(resolve(dirname(file), specifier));
      }
    };
    for (const ext of ["mjs", "cjs"])
      visit(join(temp, `node_modules/@useverdict/fmt/dist/browser.${ext}`));
  }
  if (current.name === "@useverdict/verify") {
    // Phase 2: execute a verify block through the packed tarball with the bundled Z3 solver.
    writeFileSync(
      join(temp, "verify.mjs"),
      `import assert from 'node:assert/strict';
import { parseProgram } from '@useverdict/language';
import { verifyProgram, verifySource } from '@useverdict/verify';
const source =
  '@profile("general") p(User:alice); verify "closed" { assert p(User:alice); assert not p(User:bob); }';
const report = await verifySource(source);
assert.equal(report.passed, true);
assert.deepEqual(report.verifications.map((verification) => verification.status), ['pass']);
const parsed = parseProgram(source);
if (!parsed.ok) throw parsed.error;
assert.equal((await verifyProgram(parsed.program)).passed, true);
`,
    );
    run(process.execPath, ["verify.mjs"]);
  }
  if (current.name === "@useverdict/postgres") {
    // Phase 2: install optional runtime ORM peers from the local workspace and verify all exports.
    const optionalPeerDeps = {};
    for (const pkg of ["drizzle-orm", "kysely"]) {
      optionalPeerDeps[pkg] =
        "file:" + realpathSync(join(root, "packages", "postgres", "node_modules", pkg));
    }
    writeFileSync(
      join(temp, "package.json"),
      JSON.stringify({
        private: true,
        type: "module",
        pnpm: { overrides: dependencies },
        dependencies: { ...dependencies, ...optionalPeerDeps },
      }),
    );
    run("pnpm", ["install", "--ignore-scripts", "--no-frozen-lockfile"]);
    checkExports(exports);
  }
  if (current.name === "@useverdict/cli") {
    const cli = join(temp, "node_modules/@useverdict/cli/dist/cli.mjs");
    writeFileSync(
      join(temp, "policy.vd"),
      '@database("sqlite") @table("members", user_id:"text") declare member(User);',
    );
    writeFileSync(join(temp, "test.vd"), 'test "smoke" { assert not allow(User:alice); }');
    writeFileSync(
      join(temp, "verdict.gen.yaml"),
      "version: 1\npolicy: ./policy.vd\ncatalog: ./sources.json\n",
    );
    run(process.execPath, [cli, "generate", "--config", "verdict.gen.yaml"]);
    // The sql target must resolve @useverdict/verdict/sqlgen from the packed dependency tree.
    writeFileSync(
      join(temp, "auth-policy.vd"),
      '@profile("authorization")\n@database("postgres")\n@table("docs", id: "text", owner_id: "text")\ndeclare doc_owner(Document, User);\nallow(user: User, "read", doc: Document) if doc_owner(doc, user);\n',
    );
    mkdirSync(join(temp, "queries"));
    writeFileSync(
      join(temp, "queries/readable.sql"),
      "SELECT d.id FROM docs d WHERE verdict.is_authorized(User($1), 'read', Document(d.id));\n",
    );
    writeFileSync(
      join(temp, "sql.gen.yaml"),
      "version: 1\npolicy: ./auth-policy.vd\nsql:\n  inline:\n    - src: ./queries/*.sql\n      out: ./generated-sql\n  lint:\n    unparenthesized-or-guard: error\n",
    );
    run(process.execPath, [cli, "generate", "--config", "sql.gen.yaml"]);
    const generatedSql = readFileSync(join(temp, "generated-sql/readable.gen.sql"), "utf8");
    if (
      !generatedSql.startsWith("-- Code generated by verdict. DO NOT EDIT.") ||
      generatedSql.includes("verdict.is_authorized")
    ) {
      throw new Error("packed consumer sql target produced no expanded generated SQL");
    }
    run(process.execPath, [cli, "generate", "--config", "sql.gen.yaml", "--check"]);
    writeFileSync(
      join(temp, "sources.mjs"),
      `import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteSource } from '@useverdict/sqlite';
import { createNodeSqliteAdapter } from '@useverdict/sqlite/node';
import sources from './sources.json' with { type: 'json' };
const db = new DatabaseSync(':memory:');
try {
  db.exec('CREATE TABLE members (user_id TEXT)');
  const source = createSqliteSource({ sources, adapter: createNodeSqliteAdapter(db) });
  assert.equal(source.sources[0].predicate, 'member');
  source.verifyTables();
} finally {
  db.close();
}`,
    );
    run(process.execPath, ["sources.mjs"]);
    for (const args of [
      ["--version"],
      ["commands", "--json"],
      ["validate", "policy.vd"],
      ["test", "test.vd"],
    ])
      run(process.execPath, [cli, ...args]);
  }
  console.log("Verified packed consumer: " + current.name);
} finally {
  rmSync(temp, { recursive: true, force: true });
}

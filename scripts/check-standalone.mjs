import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const require = createRequire(new URL("../packages/lsp/package.json", import.meta.url));
const {
  createMessageConnection,
  MessageType,
  StreamMessageReader,
  StreamMessageWriter,
} = require("vscode-languageserver/node.js");

const binary = resolve(process.argv[2]);
const cwd = mkdtempSync(join(tmpdir(), "verdict-standalone-"));
const executable = join(cwd, "verdict");
const env = { PATH: "" };
const directive = '@profile("authorization")\n\n// @verdict:validate mode=program\n';
const unformatted = directive + "value( 1 );\n";
const formatted = directive + "value(1);\n";

function run(args, options = {}) {
  const result = spawnSync(executable, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout: 15000,
    ...options,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${args.join(" ")}\n${result.stdout}\n${result.stderr}`);
  assert.equal(result.stderr, "", args.join(" "));
  return result.stdout;
}

async function checkLsp() {
  const child = spawn(executable, ["lsp", "--stdio"], { cwd, env, timeout: 15000 });
  const exited = once(child, "exit");
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
  const connection = createMessageConnection(
    new StreamMessageReader(child.stdout),
    new StreamMessageWriter(child.stdin),
  );
  const uri = "file:///smoke.vd";
  const diagnostics = new Promise((resolve) => {
    connection.onNotification("textDocument/publishDiagnostics", resolve);
  });
  const startupLog = new Promise((resolve) => {
    connection.onNotification("window/logMessage", resolve);
  });
  let shutdownComplete = false;
  const exchange = async () => {
    const initResult = await connection.sendRequest("initialize", {
      processId: null,
      rootUri: null,
      capabilities: {},
    });
    assert.equal(initResult.serverInfo?.name, "verdict-lsp");
    assert.ok(
      typeof initResult.serverInfo?.version === "string" &&
        initResult.serverInfo.version.length > 0,
    );
    await connection.sendNotification("initialized", {});
    const log = await startupLog;
    assert.equal(log.type, MessageType.Info);
    assert.ok(log.message.includes("verdict-lsp"));
    await connection.sendNotification("textDocument/didOpen", {
      textDocument: { uri, languageId: "verdict", version: 1, text: unformatted },
    });
    assert.deepEqual(await diagnostics, { uri, diagnostics: [] });
    const edits = await connection.sendRequest("textDocument/formatting", {
      textDocument: { uri },
      options: { tabSize: 2, insertSpaces: true },
    });
    assert.equal(edits[0]?.newText, formatted);
    await connection.sendRequest("shutdown");
    shutdownComplete = true;
    await connection.sendNotification("exit");
  };

  connection.listen();
  try {
    await Promise.race([
      exchange(),
      exited.then(([code, signal]) => {
        assert.ok(shutdownComplete, `lsp exited early with ${code ?? signal}\n${stderr}`);
      }),
    ]);
    assert.deepEqual(await exited, [0, null], stderr);
    assert.equal(stderr, "");
  } finally {
    connection.dispose();
    child.kill();
    await exited;
  }
}

try {
  copyFileSync(binary, executable);
  copyFileSync(
    new URL("../examples/document-sharing/policy.vd", import.meta.url),
    join(cwd, "policy.vd"),
  );
  // Growing a seeded table by 256 rows makes SQLite refresh its statistics.
  const growth = Array.from({ length: 256 }, (_, index) => `sample(${index + 1});`).join("\n    ");
  writeFileSync(
    join(cwd, "script.vd"),
    `value(1);
sample(0);
commit {
    delete value(1);
    value(9223372036854775807);
    ${growth}
}
query { selected: value(?v)?; }`,
  );

  assert.equal(JSON.parse(run(["validate", "policy.vd", "--json"])).valid, true);
  const test = JSON.parse(run(["test", "policy.vd", "--json"]));
  assert.equal(test.passed, true);
  assert.equal(test.tests[0].assertions.length, 4);
  const execution = JSON.parse(run(["run", "script.vd", "--json"]));
  assert.equal(execution.passed, true);
  assert.deepEqual(execution.results[0].bindings, [
    { v: { type: "int64", value: "9223372036854775807" } },
  ]);
  writeFileSync(join(cwd, "unformatted.vd"), unformatted);
  assert.equal(run(["fmt", "unformatted.vd"]), formatted);
  assert.equal(run(["fmt"], { input: unformatted }), formatted);
  await checkLsp();
  writeFileSync(
    join(cwd, "verdict.gen.yaml"),
    `version: 1
policy: ./policy.vd
authorize:
  Document:
    actions: [read]
    operations: [authorize]
catalog: ./catalog.json
typescript:
  out: ./generated
sql:
  inline:
    - src: ./query.sql
      out: ./query.gen.sql
`,
  );
  writeFileSync(
    join(cwd, "query.sql"),
    "SELECT d.id FROM documents d WHERE verdict.is_authorized(User($1::text), 'read', Document(d.id));\n",
  );
  run(["generate"]);
  run(["generate", "--check"]);
  assert.equal(JSON.parse(readFileSync(join(cwd, "catalog.json"), "utf8"))[0].table, "documents");
  assert.ok(readFileSync(join(cwd, "generated/verdict.gen.ts"), "utf8").includes("createVerdict"));
  assert.ok(readFileSync(join(cwd, "query.gen.sql"), "utf8").includes("SELECT"));
  assert.ok(JSON.parse(run(["commands", "--json"])).commands.some(({ path }) => path[0] === "lsp"));
  assert.deepEqual(JSON.parse(run(["describe", "generate", "--json"])).path, ["generate"]);
  assert.deepEqual(JSON.parse(run(["search", "format source", "--json"])).matches[0].command.path, [
    "fmt",
  ]);

  console.log(
    `Standalone CLI smoke passed on ${process.platform}-${process.arch} (${statSync(binary).size} bytes)`,
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

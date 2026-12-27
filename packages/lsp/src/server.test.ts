import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createMessageConnection,
  MessageType,
  StreamMessageReader,
  StreamMessageWriter,
  type InitializeResult,
  type LogMessageParams,
} from "vscode-languageserver/node.js";
import { version } from "../package.json";
import { startServer } from "./server.js";

afterEach(() => vi.unstubAllEnvs());

describe("server initialization", () => {
  async function initialize(origin: string | undefined) {
    vi.stubEnv("VERDICT_LSP_ORIGIN", origin);
    const input = new PassThrough();
    const output = new PassThrough();
    const client = createMessageConnection(
      new StreamMessageReader(output),
      new StreamMessageWriter(input),
    );
    const logs: LogMessageParams[] = [];
    const startupLog = new Promise<void>((resolve) => {
      client.onNotification("window/logMessage", (message: LogMessageParams) => {
        logs.push(message);
        resolve();
      });
    });
    client.listen();
    startServer({
      parserPaths: { treeSitterWasm: "", languageWasm: "" },
      input,
      output,
      entryPath: "/test/verdict-lsp",
    });
    try {
      const result = await client.sendRequest<InitializeResult>("initialize", {
        processId: null,
        rootUri: null,
        capabilities: {},
      });
      expect(logs).toEqual([]);
      await client.sendNotification("initialized", {});
      await startupLog;
      return { result, logs };
    } finally {
      client.dispose();
      // The server exits the process when its input ends or closes.
      input.removeAllListeners("end");
      input.removeAllListeners("close");
      input.end();
      output.end();
    }
  }

  it("reports its identity and startup origin", async () => {
    const { result, logs } = await initialize("workspace");
    expect(result.serverInfo).toEqual({ name: "verdict-lsp", version });
    const runtime = process.versions.bun
      ? `bun ${process.versions.bun}`
      : `node ${process.version}`;
    expect(logs).toEqual([
      {
        type: MessageType.Info,
        message: `verdict-lsp ${version} (origin=workspace, bin=/test/verdict-lsp, runtime=${runtime})`,
      },
    ]);
  });

  it("defaults the origin to direct", async () => {
    const { logs } = await initialize(undefined);
    expect(logs).toHaveLength(1);
    expect(logs[0].message).toContain("origin=direct");
  });
});

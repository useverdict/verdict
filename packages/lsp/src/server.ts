/**
 * LSP server for the Verdict language.
 *
 * Provides syntax diagnostics via tree-sitter error-tolerant parsing and
 * document formatting via verdict-fmt. Communicates over stdio so editors
 * can spawn this process directly.
 */

import { version } from "../package.json";
import {
  createConnection,
  ProposedFeatures,
  DiagnosticSeverity,
  TextDocuments,
  TextDocumentSyncKind,
  type InitializeResult,
} from "vscode-languageserver/node.js";
import { TextDocument } from "vscode-languageserver-textdocument";
import { getParser, resolveDefaultParserPaths, type Parser, type ParserPaths } from "./parser.js";

export { resolveDefaultParserPaths, type ParserPaths };
import { extractAssumptionDiagnostics } from "./semantic-diagnostics.js";
import { DocumentState } from "./document-state.js";
import { formatDocument } from "./formatting.js";

/** Name reported to language clients. */
export const LSP_SERVER_NAME = "verdict-lsp";
/** Package version reported to language clients. */
export const LSP_SERVER_VERSION: string = version;

/**
 * Options for starting the LSP server.
 */
export interface ServerOptions {
  /** Absolute paths to the WASM files needed by the parser. */
  parserPaths: ParserPaths;
  /** Use standard input/output instead of selecting transport from process arguments. */
  stdio?: boolean;
  /** Input stream, used with output when both are provided. */
  input?: NodeJS.ReadableStream;
  /** Output stream, used with input when both are provided. */
  output?: NodeJS.WritableStream;
  /** Startup origin; defaults to VERDICT_LSP_ORIGIN or direct. */
  origin?: string;
  /** Entry path; defaults to the process argument or executable path. */
  entryPath?: string;
}

/**
 * Start the Verdict LSP server.
 *
 * Creates a language server connection over stdio, registers handlers for
 * diagnostics and formatting, and begins listening. The editor manages the
 * lifecycle via the LSP shutdown/exit protocol.
 *
 * @param options - Configuration including WASM file paths for the parser.
 */
export function startServer(options: ServerOptions): void {
  const connection =
    options.input && options.output
      ? createConnection(ProposedFeatures.all, options.input, options.output)
      : options.stdio
        ? createConnection(ProposedFeatures.all, process.stdin, process.stdout)
        : createConnection(ProposedFeatures.all);
  const documents = new TextDocuments(TextDocument);

  let assumptionChecks = Promise.resolve();
  /** Per-document parse trees, keyed by document URI. */
  const documentStates = new Map<string, DocumentState>();

  /** Resolved lazily on first use. */
  let parserInstance: Parser | undefined;

  connection.onInitialize((): InitializeResult => {
    return {
      serverInfo: { name: LSP_SERVER_NAME, version: LSP_SERVER_VERSION },
      capabilities: {
        textDocumentSync: TextDocumentSyncKind.Incremental,
        documentFormattingProvider: true,
        hoverProvider: true,
      },
    };
  });

  connection.onInitialized(() => {
    const origin = options.origin ?? (process.env.VERDICT_LSP_ORIGIN?.trim() || "direct");
    const entryPath = options.entryPath ?? process.argv[1] ?? process.execPath;
    const runtime = process.versions.bun
      ? `bun ${process.versions.bun}`
      : `node ${process.version}`;
    connection.console.info(
      `${LSP_SERVER_NAME} ${LSP_SERVER_VERSION} (origin=${origin}, bin=${entryPath}, runtime=${runtime})`,
    );
  });

  /**
   * On every content change, update the document's parse tree and
   * publish fresh diagnostics to the client.
   */
  documents.onDidChangeContent(async (event) => {
    const { uri } = event.document;
    const source = event.document.getText();

    if (!parserInstance) {
      parserInstance = await getParser(options.parserPaths);
    }

    let state = documentStates.get(uri);
    if (!state) {
      state = new DocumentState(parserInstance, source);
      documentStates.set(uri, state);
    } else {
      // TextDocuments manager already applies changes; pass full replacement.
      state.update([{ text: source }], source);
    }

    const diagnostics = state.getDiagnostics();
    connection.sendDiagnostics({ uri, diagnostics });
    if (
      diagnostics.some((d) => d.severity === DiagnosticSeverity.Error) ||
      !source.includes("assume") ||
      !source.includes("verify")
    )
      return;

    // Serialize Z3 lifetimes and discard results for edited or closed documents.
    const version = event.document.version;
    const current = () =>
      documents.get(uri)?.version === version && documentStates.get(uri) === state;
    assumptionChecks = assumptionChecks
      .then(async () => {
        if (!current()) return;
        const issues = await extractAssumptionDiagnostics(source);
        if (current() && issues.length)
          connection.sendDiagnostics({ uri, diagnostics: [...diagnostics, ...issues] });
      })
      .catch((error) => connection.console.error(String(error)));
  });

  connection.onHover(
    ({ textDocument, position }) =>
      documentStates.get(textDocument.uri)?.getHover(position) ?? null,
  );

  /**
   * Format the document using verdict-fmt.
   */
  connection.onDocumentFormatting(async (params) => {
    const doc = documents.get(params.textDocument.uri);
    if (!doc) return [];
    return formatDocument(doc.getText(), doc.lineCount);
  });

  /**
   * When a document is closed, clean up its state and clear diagnostics
   * so stale squiggles don't linger in the editor.
   */
  documents.onDidClose((event) => {
    const { uri } = event.document;
    documentStates.delete(uri);
    connection.sendDiagnostics({ uri, diagnostics: [] });
  });

  documents.listen(connection);
  connection.listen();
}

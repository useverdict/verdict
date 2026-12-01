/**
 * LSP server for the Verdict language.
 *
 * Provides syntax diagnostics via tree-sitter error-tolerant parsing and
 * document formatting via verdict-fmt. Communicates over stdio so editors
 * can spawn this process directly.
 */

import {
  createConnection,
  ProposedFeatures,
  TextDocuments,
  TextDocumentSyncKind,
  type InitializeResult,
} from "vscode-languageserver/node.js";
import { TextDocument } from "vscode-languageserver-textdocument";
import { getParser, resolveDefaultParserPaths, type Parser, type ParserPaths } from "./parser.js";

export { resolveDefaultParserPaths, type ParserPaths };
import { DocumentState } from "./document-state.js";
import { formatDocument } from "./formatting.js";

/**
 * Options for starting the LSP server.
 */
export interface ServerOptions {
  /** Absolute paths to the WASM files needed by the parser. */
  parserPaths: ParserPaths;
  /** Use standard input/output instead of selecting transport from process arguments. */
  stdio?: boolean;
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
  const connection = options.stdio
    ? createConnection(ProposedFeatures.all, process.stdin, process.stdout)
    : createConnection(ProposedFeatures.all);
  const documents = new TextDocuments(TextDocument);

  /** Per-document parse trees, keyed by document URI. */
  const documentStates = new Map<string, DocumentState>();

  /** Resolved lazily on first use. */
  let parserInstance: Parser | undefined;

  connection.onInitialize((): InitializeResult => {
    return {
      capabilities: {
        textDocumentSync: TextDocumentSyncKind.Incremental,
        documentFormattingProvider: true,
      },
    };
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

    connection.sendDiagnostics({
      uri,
      diagnostics: state.getDiagnostics(),
    });
  });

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

/**
 * Binary entry point — starts the LSP server immediately.
 * Editors spawn this process and communicate over stdio.
 */
import { startServer } from "./server.js";
import { resolveDefaultParserPaths } from "./parser.js";

startServer({
  parserPaths: resolveDefaultParserPaths(),
});

import { version } from "../package.json";
import { commandRegistry } from "./command-registry.js";
import { runCli } from "./command-runner.js";

await runCli(process.argv.slice(2), commandRegistry, version);

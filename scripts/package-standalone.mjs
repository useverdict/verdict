import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const cliManifest = JSON.parse(
  readFileSync(new URL("../packages/cli/package.json", import.meta.url), "utf8"),
);
const binary = resolve(process.argv[2] ?? "dist/verdict");
const target = process.argv[3] ?? `${process.platform}-${process.arch}`;
const archiveName = `verdict-${cliManifest.version}-${target}.tar.gz`;
const archivePath = resolve(dirname(binary), archiveName);
const stagingDir = mkdtempSync(join(tmpdir(), "verdict-package-"));

try {
  const stagedBinary = join(stagingDir, "verdict");
  copyFileSync(binary, stagedBinary);
  chmodSync(stagedBinary, 0o755);
  execFileSync("tar", ["-czf", archivePath, "-C", stagingDir, "verdict"], { stdio: "inherit" });
  const digest = createHash("sha256").update(readFileSync(archivePath)).digest("hex");
  const size = statSync(archivePath).size;
  console.log(`${digest}  ${archiveName} (${size} bytes)`);
} finally {
  rmSync(stagingDir, { recursive: true, force: true });
}

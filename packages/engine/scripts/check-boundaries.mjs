import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const publicEntries = new Set(["./internal.js"]);
const errors = [];
function imports(file) {
  const source = ts.createSourceFile(
    file,
    readFileSync(new URL(file, root), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const modules = [];
  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      modules.push(node.moduleSpecifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      modules.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return modules;
}
for (const name of imports("src/sql-engine.ts")) {
  if (!publicEntries.has(name))
    errors.push(`Default composition imports a private component: ${name}`);
}
function checkComponents(directory) {
  for (const entry of readdirSync(new URL(directory, root), { withFileTypes: true })) {
    const file = `${directory}/${entry.name}`;
    if (entry.isDirectory()) checkComponents(file);
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      for (const name of imports(file)) {
        if (name.startsWith("cloudflare:") || name.startsWith("@cloudflare/"))
          errors.push(`${file} imports a platform runtime: ${name}`);
        if (
          !["src/index.ts", "src/internal.ts", "src/sqlite-backend.ts"].includes(file) &&
          name.endsWith("sql-engine.js")
        )
          errors.push(`${file} depends on the default facade`);
      }
    }
  }
}
checkComponents("src");
for (const name of imports("scripts/check-composition.ts")) {
  if (!name.startsWith("@useverdict/engine"))
    errors.push(`Composition consumer bypasses package exports: ${name}`);
}
const manifest = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const require = createRequire(import.meta.url);
for (const entry of ["", "sqlite", "internal"]) {
  const conditions = manifest.exports[entry ? `./${entry}` : "."];
  for (const mode of ["import", "require"]) {
    for (const file of Object.values(conditions[mode])) {
      if (!existsSync(new URL(file, root))) errors.push(`Missing built package contract: ${file}`);
    }
  }
  const specifier = entry ? `@useverdict/engine/${entry}` : "@useverdict/engine";
  require(specifier);
  await import(specifier);
}
if (errors.length) throw new Error(errors.join("\n"));
console.log(
  "Engine boundaries passed: default root uses public components; runtime ownership and built exports remain separate.",
);

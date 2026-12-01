import { readdirSync } from "node:fs";
import { dirname, resolve, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const sourceRoot = resolve(root, "src");
const registryFile = resolve(sourceRoot, "command-registry.ts");
const outputOwners = new Set([resolve(sourceRoot, "command-runner.ts")]);
const cittyOwners = new Set([resolve(sourceRoot, "command-runner.ts")]);
const files = [];
function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = resolve(directory, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) files.push(file);
  }
}
collect(sourceRoot);
const program = ts.createProgram(files, {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  skipLibCheck: true,
  strict: true,
});
const checker = program.getTypeChecker();
const errors = new Set();
function fail(source, node, message) {
  const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source));
  errors.add(`${relative(root, source.fileName)}:${line + 1}:${character + 1}: ${message}`);
}
function modulePath(source, specifier) {
  if (!specifier.startsWith(".")) return undefined;
  const path = specifier.replace(/\.js$/, ".ts");
  return resolve(dirname(source.fileName), extname(path) ? path : `${path}.ts`);
}
function imports(source) {
  const modules = [];
  function visit(node) {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const typeOnly = ts.isImportDeclaration(node)
        ? node.importClause?.isTypeOnly
        : node.isTypeOnly;
      if (!typeOnly) modules.push({ node, specifier: node.moduleSpecifier.text });
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      ts.isStringLiteral(node.arguments[0])
    )
      modules.push({ node, specifier: node.arguments[0].text });
    ts.forEachChild(node, visit);
  }
  visit(source);
  return modules;
}
function runtimeBindings(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (!clause) return ["*"];
    if (clause.isTypeOnly) return [];
    const bindings = clause.namedBindings;
    return [
      ...(clause.name ? ["default"] : []),
      ...(bindings
        ? ts.isNamespaceImport(bindings)
          ? ["*"]
          : bindings.elements
              .filter((item) => !item.isTypeOnly)
              .map((item) => (item.propertyName ?? item.name).text)
        : []),
    ];
  }
  if (ts.isExportDeclaration(node)) {
    if (node.isTypeOnly) return [];
    return node.exportClause && ts.isNamedExports(node.exportClause)
      ? node.exportClause.elements
          .filter((item) => !item.isTypeOnly)
          .map((item) => (item.propertyName ?? item.name).text)
      : ["*"];
  }
  return ["*"];
}
// Resolve ordinary aliases and destructuring without executing command modules.
function origin(node, seen = new Set()) {
  if (!node || seen.has(node)) return undefined;
  seen.add(node);
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node))
    return origin(node.expression, seen);
  if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    const base = origin(node.expression, seen);
    const member = ts.isPropertyAccessExpression(node)
      ? node.name.text
      : ts.isStringLiteral(node.argumentExpression)
        ? node.argumentExpression.text
        : "*";
    return base ? `${base}.${member}` : undefined;
  }
  if (!ts.isIdentifier(node)) return undefined;
  if (["console", "process", "globalThis"].includes(node.text)) return node.text;
  const symbol = checker.getSymbolAtLocation(node);
  for (const declaration of symbol?.declarations ?? []) {
    if (ts.isVariableDeclaration(declaration)) return origin(declaration.initializer, seen);
    if (ts.isBindingElement(declaration)) {
      const parent = declaration.parent.parent;
      if (ts.isVariableDeclaration(parent)) {
        const base = origin(parent.initializer, seen);
        return base
          ? `${base}.${(declaration.propertyName ?? declaration.name).getText()}`
          : undefined;
      }
    }
    if (
      ts.isImportSpecifier(declaration) ||
      ts.isNamespaceImport(declaration) ||
      ts.isImportClause(declaration)
    ) {
      let parent = declaration;
      while (parent && !ts.isImportDeclaration(parent)) parent = parent.parent;
      const module = parent?.moduleSpecifier;
      if (!module || !ts.isStringLiteral(module)) continue;
      const name = ts.isImportSpecifier(declaration)
        ? (declaration.propertyName ?? declaration.name).text
        : "*";
      if (["node:process", "process"].includes(module.text))
        return name === "*" || name === "default" ? "process" : `process.${name}`;
      if (["node:console", "console"].includes(module.text)) return "console";
      if (
        modulePath(parent.getSourceFile(), module.text) === resolve(sourceRoot, "output.ts") &&
        name === "output"
      )
        return "output";
      if (
        modulePath(parent.getSourceFile(), module.text) === resolve(sourceRoot, "output.ts") &&
        name === "*"
      )
        return "output-module";
    }
  }
  return undefined;
}
function isOutput(value) {
  if (!value) return false;
  const normalized = value.replace(/^globalThis\./, "");
  return (
    normalized === "console" ||
    normalized.startsWith("console.") ||
    /^(process\.(stdout|stderr|exit|exitCode))(\.|$)/.test(normalized) ||
    normalized === "output" ||
    normalized === "output-module.output"
  );
}
const registry = program.getSourceFile(registryFile);
if (!registry) throw new Error("Missing command registry");
const registered = new Set();
// Inventory only definitions reachable from the registry construction. A reference
// in unrelated metadata does not make a command executable or discoverable.
let registryInput;
function findRegistryInput(node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
    if (
      node.name.text === "commandRegistry" &&
      ts.isCallExpression(node.initializer) &&
      ts.isIdentifier(node.initializer.expression) &&
      node.initializer.expression.text === "createCommandRegistry"
    )
      registryInput = node.initializer.arguments[0];
  }
  ts.forEachChild(node, findRegistryInput);
}
findRegistryInput(registry);
if (!registryInput) errors.add("Missing createCommandRegistry input");
const visited = new Set();
function visitRegistered(node) {
  if (!node || visited.has(node)) return;
  visited.add(node);
  if (ts.isIdentifier(node)) {
    const symbol = checker.getSymbolAtLocation(node);
    for (const declaration of symbol?.declarations ?? []) {
      if (ts.isVariableDeclaration(declaration)) visitRegistered(declaration.initializer);
      let parent = declaration;
      while (parent && !ts.isImportDeclaration(parent)) parent = parent.parent;
      if (parent && ts.isStringLiteral(parent.moduleSpecifier)) {
        const file = modulePath(registry, parent.moduleSpecifier.text);
        if (file?.startsWith(resolve(sourceRoot, "commands") + "/")) registered.add(file);
      }
    }
  }
  if (
    ts.isCallExpression(node) &&
    node.expression.kind === ts.SyntaxKind.ImportKeyword &&
    ts.isStringLiteral(node.arguments[0])
  ) {
    const file = modulePath(registry, node.arguments[0].text);
    if (file?.startsWith(resolve(sourceRoot, "commands") + "/")) registered.add(file);
  }
  ts.forEachChild(node, visitRegistered);
}
visitRegistered(registryInput);
for (const file of files) {
  const source = program.getSourceFile(file);
  if (file.startsWith(resolve(sourceRoot, "commands") + "/") && !registered.has(file))
    fail(source, source, "Command module is missing from command-registry.ts");
  const contractBoundaries = [];
  const executionBodies = [];
  function findContractBoundaries(node) {
    if (ts.isFunctionLike(node) && node.body) executionBodies.push(node.body);
    if (ts.isCallExpression(node)) {
      let symbol = checker.getSymbolAtLocation(node.expression);
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      if (
        ["defineCommandDefinition", "defineStreamDefinition"].includes(symbol?.name) &&
        symbol.declarations?.some(
          (declaration) =>
            declaration.getSourceFile().fileName === resolve(sourceRoot, "command-definition.ts"),
        )
      )
        contractBoundaries.push(node);
    }
    if (
      file === registryFile &&
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "commandDefinitions"
    )
      contractBoundaries.push(node);
    ts.forEachChild(node, findContractBoundaries);
  }
  findContractBoundaries(source);
  if (contractBoundaries.length) {
    for (const diagnostic of program.getSemanticDiagnostics(source)) {
      if (
        diagnostic.category === ts.DiagnosticCategory.Error &&
        !executionBodies.some(
          (body) => diagnostic.start >= body.getStart(source) && diagnostic.start < body.end,
        ) &&
        contractBoundaries.some(
          (node) => diagnostic.start >= node.getStart(source) && diagnostic.start < node.end,
        )
      )
        errors.add(
          `${relative(root, file)}: Invalid command contract: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`,
        );
    }
  }
  for (const { node, specifier } of imports(source)) {
    const bindings = runtimeBindings(node);
    if (specifier === "citty" && bindings.length && !cittyOwners.has(file))
      fail(
        source,
        node,
        "Use the shared definition/runner instead of a Citty runtime import or reexport",
      );
    if (
      !outputOwners.has(file) &&
      ((modulePath(source, specifier) === resolve(sourceRoot, "output.ts") &&
        bindings.includes("output")) ||
        ["console", "node:console"].includes(specifier))
    )
      fail(source, node, "Process output belongs to the shared runner");
  }
  if (!outputOwners.has(file)) {
    function visit(node) {
      if (
        (ts.isIdentifier(node) ||
          ts.isPropertyAccessExpression(node) ||
          ts.isElementAccessExpression(node)) &&
        isOutput(origin(node))
      )
        fail(source, node, "Process output and exit status belong to the shared runner");
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
if (errors.size) {
  console.error([...errors].join("\n"));
  process.exitCode = 1;
} else
  console.log(`CLI command conventions passed (${registered.size} registered command modules).`);

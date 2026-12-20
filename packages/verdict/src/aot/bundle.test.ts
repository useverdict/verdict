import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "tsdown";
import { expect, it } from "vitest";

it("bundles AOT and Neon without the compiler or filesystem", async () => {
  const modules = new Set<string>();
  await build({
    config: false,
    entry: {
      aot: fileURLToPath(new URL("../../dist/aot.mjs", import.meta.url)),
      neon: fileURLToPath(import.meta.resolve("@useverdict/postgres/adapters/neon")),
    },
    platform: "neutral",
    format: "esm",
    dts: false,
    write: false,
    clean: false,
    deps: { alwaysBundle: [/^@useverdict\//] },
    plugins: [
      {
        name: "verify-runtime-graph",
        generateBundle() {
          for (const id of this.getModuleIds()) modules.add(id);
        },
      },
    ],
  });
  expect([...modules].some((id) => id.includes("aot.mjs"))).toBe(true);
  expect(
    [...modules].filter((id) =>
      /@useverdict\/(?:engine|language|postgres\/compile)|\/packages\/(?:engine|language)\/|node:fs|\/assembly-[^/]+\.mjs/.test(
        id,
      ),
    ),
  ).toEqual([]);
}, 30000);

it("builds Prisma adapter entrypoints without external @prisma/* runtime imports", async () => {
  const prismaMjsPath = fileURLToPath(import.meta.resolve("@useverdict/postgres/prisma"));
  const prismaCjsPath = prismaMjsPath.replace(/\.mjs$/, ".cjs");
  const [esm, cjs] = await Promise.all([
    readFile(prismaMjsPath, "utf8"),
    readFile(prismaCjsPath, "utf8"),
  ]);
  expect(esm).not.toMatch(/@prisma\//);
  expect(cjs).not.toMatch(/@prisma\//);
});

import { defineConfig } from "tsdown";
export default defineConfig({
  entry: { compile: "./src/compile.ts", index: "./src/index.ts", node: "./src/node.ts" },
  format: ["esm", "cjs"],
  dts: true,
});

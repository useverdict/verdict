import { defineConfig } from "tsdown";
export default defineConfig({
  entry: { index: "./src/index.ts", aot: "./src/aot/index.ts", sqlgen: "./src/sqlgen/index.ts" },
  format: ["esm", "cjs"],
  dts: true,
});

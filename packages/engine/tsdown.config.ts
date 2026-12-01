import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["./src/index.ts", "./src/sqlite.ts", "./src/internal.ts"],
  format: ["esm", "cjs"],
  dts: true,
});

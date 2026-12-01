import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: ["./src/bin.ts"],
    format: ["esm"],
    banner: { js: "#!/usr/bin/env node" },
  },
  {
    entry: ["./src/server.ts", "./src/lint.ts"],
    dts: { oxc: false },
    format: ["esm"],
    clean: false,
  },
]);

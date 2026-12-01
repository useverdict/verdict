import { defineConfig } from "tsdown";

export default defineConfig([
  { entry: ["src/index.ts", "src/node.ts"], format: ["esm"], dts: true },
  {
    entry: ["src/cli.ts"],
    format: ["esm"],
    banner: { js: "#!/usr/bin/env node" },
    deps: {
      alwaysBundle: [/^@useverdict\/(?:engine|language|values)(?:\/.*)?$/],
    },
    clean: false,
  },
]);

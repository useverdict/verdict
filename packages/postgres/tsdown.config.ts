import { defineConfig } from "tsdown";
export default defineConfig({
  entry: {
    drizzle: "./src/drizzle.ts",
    kysely: "./src/kysely.ts",
    prisma: "./src/prisma.ts",

    compile: "./src/compile.ts",
    index: "./src/index.ts",
    adapters: "./src/adapters/index.ts",
    "adapters-node-postgres": "./src/adapters/node-postgres.ts",
    "adapters-postgres-js": "./src/adapters/postgres-js.ts",
    "adapters-neon": "./src/adapters/neon.ts",
    "adapters-bun-sql": "./src/adapters/bun-sql.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
});

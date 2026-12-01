import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    sequence: {
      sequential: true,
    },
  },
});

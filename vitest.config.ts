import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    coverage: {
      include: ["src/engine/**", "src/server/**", "src/app/api/**", "cli/**"],
      thresholds: { lines: 90 },
      reporter: ["text-summary"],
    },
  },
});

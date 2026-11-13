import path from "node:path";
import { defineConfig } from "vitest/config";

const integration = process.env.VITEST_INTEGRATION === "1";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    environment: "node",
    include: integration
      ? ["tests/integration/**/*.test.ts"]
      : ["tests/unit/**/*.test.ts"],
    globalSetup: integration ? ["tests/integration/global-setup.ts"] : [],
    fileParallelism: !integration,
    passWithNoTests: integration,
  },
});

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["simulator/test/**/*.test.ts", "tests/**/*.test.ts"],
    environment: "node"
  }
});

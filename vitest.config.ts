import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    env: { DATABASE_URL: "postgresql://paynora:paynora@localhost:5432/paynora_test" },
    fileParallelism: false,
    testTimeout: 20000,
  },
});

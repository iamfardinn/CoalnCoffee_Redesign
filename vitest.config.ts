import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/globalSetup.ts"],
    // Route tests share one SQLite file, so run test files one after another
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      // A separate database: tests never touch prisma/dev.db
      DATABASE_URL: "file:./test.db",
      SESSION_SECRET: "test-only-secret-not-for-real-use",
      REDIS_URL: "",
    },
  },
});

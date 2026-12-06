import { defineConfig } from "vitest/config";
import path from "node:path";

// Integration tests run against the LOCAL Supabase stack (npm run db:start).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "src/test/server-only.ts") } },
  test: {
    environment: "node",
    include: ["tests/**/*.int.test.ts"],
    testTimeout: 20000,
    fileParallelism: false,
  },
});

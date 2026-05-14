import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["test/integration/**/*.test.ts"],
    exclude: ["node_modules", "dist"],
    globalSetup: ["./test/integration/setup.ts"],
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    coverage: {
      reporter: ["lcov", "text"],
      reportsDirectory: "coverage-integration",
    },
  },
});

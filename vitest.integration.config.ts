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
    // Every integration file shares one Postgres. Running files concurrently
    // lets their beforeAll fixtures interleave — one file's cleanup wipes
    // another's seed rows mid-run, making the suite order-dependent and flaky.
    // Force files to run one at a time.
    fileParallelism: false,
    coverage: {
      reporter: ["lcov", "text"],
      reportsDirectory: "coverage-integration"
    }
  }
});

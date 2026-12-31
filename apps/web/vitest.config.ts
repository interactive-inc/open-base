import { defineConfig } from "vitest/config"
import { resolve } from "node:path"

const webSource = resolve(import.meta.dirname, "src")

export default defineConfig({
  resolve: {
    alias: [{ find: "@tests", replacement: resolve(import.meta.dirname, "tests") }],
  },
  plugins: [
    {
      // @/ は core の試験からも web の src を指す。
      name: "project-paths",
      async resolveId(id, importer) {
        if (!id.startsWith("@/")) {
          return
        }
        return this.resolve(resolve(webSource, id.slice(2)), importer, { skipSelf: true })
      },
    },
  ],
  test: {
    include: [
      "{src,tests}/**/*.test.ts",
      "../../packages/core/src/**/*.test.ts",
      "../../scripts/web/**/*.test.ts",
    ],
    testTimeout: 60000,
    hookTimeout: 60000,
    maxWorkers: 3,
    setupFiles: [
      "./tests/d1/support/stop-local-d1.preload.ts",
      "./tests/d1/support/workers-streams.preload.ts",
    ],
  },
})

import { defineConfig } from "vitest/config"
import { resolve } from "node:path"

export default defineConfig({
  resolve: {
    alias: [
      { find: "@system/test", replacement: resolve(import.meta.dirname, "src/lib/system/test") },
      { find: "@tests", replacement: resolve(import.meta.dirname, "tests") },
      {
        find: "@open-base/core/schema",
        replacement: resolve(import.meta.dirname, "../../packages/core/src/database/schema.ts"),
      },
    ],
  },
  plugins: [
    {
      name: "project-paths",
      async resolveId(id, importer) {
        if (!id.startsWith("@/")) return
        for (const root of ["src", "../../packages/core/src"]) {
          const hit = await this.resolve(
            resolve(import.meta.dirname, root, id.slice(2)),
            importer,
            { skipSelf: true },
          )
          if (hit) return hit
        }
      },
    },
  ],
  test: {
    include: [
      "src/**/*.test.ts",
      "../../packages/core/src/**/*.test.ts",
      "../../scripts/web/**/*.test.ts",
    ],
    testTimeout: 60000,
    hookTimeout: 60000,
    maxWorkers: 3,
    setupFiles: ["./tests/d1/support/stop-local-d1.preload.ts"],
  },
})

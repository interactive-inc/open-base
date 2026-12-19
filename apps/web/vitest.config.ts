import { defineConfig } from "vitest/config"
import { resolve, sep } from "node:path"

const webSource = resolve(import.meta.dirname, "src")
const coreRoot = resolve(import.meta.dirname, "../../packages/core")
const coreSource = resolve(coreRoot, "src")

export default defineConfig({
  resolve: {
    alias: [
      { find: "@system/test", replacement: resolve(import.meta.dirname, "src/lib/system/test") },
      { find: "@tests", replacement: resolve(import.meta.dirname, "tests") },
    ],
  },
  plugins: [
    {
      // `@/` はimportする側のpackageのsrcを指す。webとscriptsはwebのsrcだけを探し、
      // coreは `@open-base/core/...` で参照する。core内の `@/` はcoreのsrcを先に探し、
      // coreのテストに限りwebのテスト補助も探す。
      name: "project-paths",
      async resolveId(id, importer) {
        if (!id.startsWith("@/")) return
        const fromCore = importer?.startsWith(coreRoot + sep) === true
        const fromCoreTest = fromCore && /\.test(?:-support)?\.ts$/.test(importer ?? "")
        const roots = fromCoreTest ? [coreSource, webSource] : fromCore ? [coreSource] : [webSource]
        for (const root of roots) {
          const hit = await this.resolve(resolve(root, id.slice(2)), importer, { skipSelf: true })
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

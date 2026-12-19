import { defineConfig } from "vite-plus"
import corePackage from "./package.json" with { type: "json" }

export default defineConfig({
  pack: {
    entry: ["src/**/*.ts", "!src/**/*.test.ts", "!src/**/*.test-support.ts"],
    root: "src",
    unbundle: true,
    platform: "neutral",
    tsconfig: "tsconfig.build.json",
    dts: true,
    deps: {
      // 自己参照はpackage名のまま残し、配布物の exports でdistへ解決させる。
      neverBundle: (id) => id.startsWith(`${corePackage.name}/`),
    },
  },
})

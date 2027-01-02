import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, expect, test } from "vitest"
import { inspectCorePackage } from "./check-core-package"

const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function packedPackage(files: Readonly<Record<string, string>>): string {
  const directory = mkdtempSync(join(tmpdir(), "core-package-test-"))
  directories.push(directory)
  const pkg = {
    name: "@example/core",
    exports: {
      "./system/*": {
        types: "./dist/contexts/system/*.d.ts",
        import: "./dist/contexts/system/*.js",
      },
      "./migrations/*": "./migrations/*",
    },
    peerDependencies: { zod: "^4.0.0" },
  }
  const entries = {
    "package.json": JSON.stringify(pkg),
    "migrations/meta/_journal.json": "{}",
    "dist/contexts/system/a/value.js": "export const value = 1\n",
    "dist/contexts/system/a/value.d.ts": "export declare const value = 1\n",
    ...files,
  }
  for (const [file, text] of Object.entries(entries)) {
    mkdirSync(dirname(join(directory, file)), { recursive: true })
    writeFileSync(join(directory, file), text)
  }
  return directory
}

test("自己参照、相対参照、宣言した依存だけの配布物を通す", () => {
  const directory = packedPackage({
    "dist/contexts/system/b/use.js": [
      'import { value } from "@example/core/system/a/value"',
      'import { z } from "zod"',
      'import { value as same } from "../a/value.js"',
      "export const use = [value, same, z]",
    ].join("\n"),
    "dist/contexts/system/b/use.d.ts": [
      'import { value } from "@example/core/system/a/value"',
      'export declare const use: [typeof value, typeof import("../a/value.js").value]',
    ].join("\n"),
  })

  expect(inspectCorePackage(directory)).toEqual([])
})

test("別名、srcへの参照、未宣言の依存、解決できない自己参照を検出する", () => {
  const directory = packedPackage({
    "dist/contexts/system/b/use.d.ts": [
      'import type { A } from "@/contexts/system/a/value"',
      'import type { B } from "../../../../src/contexts/system/a/value.ts"',
      'import type { C } from "hono"',
      'import type { D } from "@example/core/system/a/missing"',
      'import type { E } from "@example/core/company/a/value"',
    ].join("\n"),
  })

  expect(inspectCorePackage(directory)).toEqual([
    "dist/contexts/system/b/use.d.ts: 依存に宣言していない参照です: @/contexts/system/a/value",
    "dist/contexts/system/b/use.d.ts: 解決できない相対参照です: ../../../../src/contexts/system/a/value.ts",
    "dist/contexts/system/b/use.d.ts: 依存に宣言していない参照です: hono",
    "dist/contexts/system/b/use.d.ts: 自己参照の解決先が配布物にありません: @example/core/system/a/missing",
    "dist/contexts/system/b/use.d.ts: exports に無い自己参照です: @example/core/company/a/value",
  ])
})

test("前の経路は長い鍵を優先して解決し、先の無い exports を検出する", () => {
  const directory = packedPackage({
    "dist/contexts/access/c/value.js": "export const value = 1\n",
    "dist/contexts/access/c/use.js": 'export { value } from "@example/core/system/c/value"\n',
  })
  const file = join(directory, "package.json")
  const pkg = JSON.parse(readFileSync(file, "utf8"))
  pkg.exports["./system/c/*"] = "./dist/contexts/access/c/*.js"
  pkg.exports["./system/d/*"] = "./dist/contexts/access/d/*.js"
  writeFileSync(file, JSON.stringify(pkg))

  expect(inspectCorePackage(directory)).toEqual([
    "package.json: exports ./system/d/* の先が配布物にありません: ./dist/contexts/access/d/*.js",
  ])
})

test("srcやテストの同梱と、migrationの欠落を検出する", () => {
  const directory = packedPackage({
    "src/contexts/system/a/value.ts": "export const value = 1\n",
    "dist/contexts/system/a/value.test.js": "export {}\n",
  })
  rmSync(join(directory, "migrations"), { recursive: true })

  expect(inspectCorePackage(directory)).toEqual([
    "dist/contexts/system/a/value.test.js: 配布物にsrcかテストが含まれています",
    "src/contexts/system/a/value.ts: 配布物にsrcかテストが含まれています",
    "migrations/meta/_journal.json: 配布物にmigrationがありません",
  ])
})

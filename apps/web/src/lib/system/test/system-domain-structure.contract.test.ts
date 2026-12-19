import { sourceFiles, sourceText } from "@tests/sources"
import { describe, expect, test } from "vitest"

const bucketSuffixes: Readonly<Record<string, RegExp>> = {
  entities: /\.entity(?:\.test)?\.ts$/,
  values: /\.value(?:\.test)?\.ts$/,
  schemas: /\.schema(?:\.test)?\.ts$/,
  catalogs: /\.catalog(?:\.test)?\.ts$/,
  definitions: /\.definition(?:\.test)?\.ts$/,
  policies: /\.policy(?:\.test)?\.ts$/,
}

const bucketNames = Object.keys(bucketSuffixes)

describe("System domain structure", () => {
  const files = sourceFiles("packages/core/src/contexts/system/*/domain/**/*.ts")
  test("domain直下をmodel bucketとerror定義だけに限定する", () => {
    const buckets = new Set<string>()
    for (const file of files) {
      const path = file.split("/domain/")[1]
      if (path === "errors.ts") continue
      buckets.add(path.split("/")[0])
    }
    expect([...buckets].sort()).toEqual([...bucketNames].sort())
  })
  test("各bucketにはそのsuffixのfileだけを置く", () => {
    expect(
      files.filter((file) => {
        const path = file.split("/domain/")[1]
        return path !== "errors.ts" && !bucketSuffixes[path.split("/")[0]]?.test(path)
      }),
    ).toEqual([])
  })
  test("各モデルのErrorを所有者のdomain直下のerrors.tsに集約する", () => {
    const errors = files.filter((file) => /^export class \w*Error\b/m.test(sourceText(file)))
    expect(errors.length).toBeGreaterThan(0)
    expect(errors.filter((file) => !file.endsWith("/domain/errors.ts"))).toEqual([])
  })
})

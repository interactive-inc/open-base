import { expect, test } from "vitest"
import { inspectHttpRoot, inspectSingleRole } from "./check-code-structure"

test("処理を二つ公開するファイルを断り、添えた型、定数、スキーマと多重定義は許す", () => {
  const mixed = "export function a() {}\nexport class B {}"
  expect(inspectSingleRole("a.ts", mixed)).toHaveLength(1)
  expect(
    inspectSingleRole("a.ts", "export const a = () => 1\nexport const b = () => 2"),
  ).toHaveLength(1)
  const single = `export type A = string
export const LIMIT = 1
export function a(value: string): string
export function a(value: number): number
export function a(value: unknown) { return value }
function hidden() {}`
  expect(inspectSingleRole("a.ts", single)).toEqual([])
  expect(inspectSingleRole("errors.ts", mixed)).toEqual([])
})

test("HTTPの合成の直下には、登録した共通の部品だけを置く", () => {
  expect(inspectHttpRoot(["api/http/factory.ts"])).toEqual([])
  expect(inspectHttpRoot(["api/http/example-references.ts"])).toHaveLength(1)
})

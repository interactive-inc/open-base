import { expect, test } from "vitest"
import { cycles } from "@open-base/core/work/plan/lib/phases/utils"

test("保存版の依存関係と新しい工程から循環を検出する", () => {
  const graph = {
    phases: [
      { snapshot: { id: "a", depends_on: ["b"] } },
      { snapshot: { id: "b", depends_on: ["c"] } },
    ],
  }
  expect(cycles(graph, { id: "c", depends_on: ["a"] })).toBe(true)
  expect(cycles(graph, { id: "c", depends_on: [] })).toBe(false)
})

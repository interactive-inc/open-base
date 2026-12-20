import { expect, test } from "vitest"
import { createsPlanDependencyCycle } from "@open-base/core/work/plan/domain/policies/plan-dependency-cycle.policy"

const graph = [
  { id: "a", depends_on: [] },
  { id: "b", depends_on: ["a"] },
  { id: "c", depends_on: ["b"] },
  { id: "d", depends_on: ["a", "c"] },
]

test("前の工程から依存をたどって自分に戻れるときだけ循環とする", () => {
  expect(createsPlanDependencyCycle(graph, { id: "a", depends_on: ["d"] })).toBe(true)
  expect(createsPlanDependencyCycle(graph, { id: "a", depends_on: ["a"] })).toBe(true)
  expect(createsPlanDependencyCycle(graph, { id: "b", depends_on: ["a", "c"] })).toBe(true)
  // 枝分かれして合流するだけの依存は循環ではない。
  expect(createsPlanDependencyCycle(graph, { id: "e", depends_on: ["b", "d"] })).toBe(false)
  expect(createsPlanDependencyCycle(graph, { id: "c", depends_on: ["a"] })).toBe(false)
})

test("変更する工程の古い依存は使わず、新しい依存で判定する", () => {
  // c は b に依存していたが、a だけに付け替えるなら、b が c に依存しても循環しない。
  const changed = [...graph.filter((node) => node.id !== "c"), { id: "c", depends_on: ["a"] }]
  expect(createsPlanDependencyCycle(changed, { id: "b", depends_on: ["c"] })).toBe(false)
  expect(createsPlanDependencyCycle(graph, { id: "b", depends_on: ["c"] })).toBe(true)
})

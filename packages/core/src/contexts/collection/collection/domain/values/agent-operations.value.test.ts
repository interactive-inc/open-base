import { AgentOperationsValue } from "@open-base/core/collection/collection/domain/values/agent-operations.value"
import { expect, test } from "vitest"

test("定義の変更には参照と設計の権限が必要で、検索には参照だけを求める", () => {
  const operations = new AgentOperationsValue({ names: ["definition", "search"] })

  expect(operations.requiredPermissionsFor("definition")).toEqual([
    "collection:read",
    "collection:design",
  ])
  expect(operations.requiredPermissionsFor("search")).toEqual(["collection:read"])
  expect(operations.isCoveredBy(new Set(["collection:read"]))).toBe(false)
  expect(() => new AgentOperationsValue({ names: ["search", "search"] })).toThrow()
})

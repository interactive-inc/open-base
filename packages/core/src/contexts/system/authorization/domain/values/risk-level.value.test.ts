import { RiskLevelValue } from "@open-base/core/system/authorization/domain/values/risk-level.value"
import { expect, test } from "vitest"

test("機能文書の名前と段階を往復し、知らない名前は段階にしない", () => {
  expect(["低", "中", "高", "重大"].map((label) => RiskLevelValue.fromLabel(label)?.name)).toEqual([
    "low",
    "medium",
    "high",
    "critical",
  ])
  expect(new RiskLevelValue({ name: "critical" }).label).toBe("重大")
  expect(RiskLevelValue.fromLabel("low")).toBeNull()
})

test("段階は影響の大きい順に比べる", () => {
  const high = new RiskLevelValue({ name: "high" })

  expect(high.isAtLeast("medium")).toBe(true)
  expect(high.isAtLeast("high")).toBe(true)
  expect(high.isAtLeast("critical")).toBe(false)
})

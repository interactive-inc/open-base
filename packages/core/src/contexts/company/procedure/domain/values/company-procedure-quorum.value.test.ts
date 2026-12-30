import { expect, test } from "vitest"
import { CompanyProcedureQuorumValue } from "@open-base/core/company/procedure/domain/values/company-procedure-quorum.value"

test("通常候補がいない段はどの方式でも開けない", () => {
  for (const mode of ["any", "all", "minimum"] as const) {
    const quorum = new CompanyProcedureQuorumValue({ mode, minimum: 2 })
    expect(quorum.requiredFor(0)).toBeNull()
    expect(quorum.requiredFor(Number.NaN)).toBeNull()
    expect(quorum.requiredFor(1.5)).toBeNull()
  }
})

test("一人、全員、指定人数の成立境界", () => {
  expect(new CompanyProcedureQuorumValue({ mode: "any", minimum: null }).requiredFor(3)).toBe(1)
  expect(new CompanyProcedureQuorumValue({ mode: "all", minimum: null }).requiredFor(3)).toBe(3)
  const quorum = new CompanyProcedureQuorumValue({ mode: "minimum", minimum: 2 })
  expect(quorum.requiredFor(1)).toBeNull()
  expect(quorum.requiredFor(2)).toBe(2)
  expect(quorum.requiredFor(3)).toBe(2)
})

test("指定人数が不明か不正な段を一人の承認に読み替えない", () => {
  for (const minimum of [null, 0, -1, 1.5, Number.NaN]) {
    expect(new CompanyProcedureQuorumValue({ mode: "minimum", minimum }).requiredFor(3)).toBeNull()
  }
})

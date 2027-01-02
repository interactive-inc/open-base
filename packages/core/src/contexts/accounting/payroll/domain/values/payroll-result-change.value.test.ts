import { expect, test } from "vitest"
import { PayrollResultChangeValue } from "@open-base/core/accounting/payroll/domain/values/payroll-result-change.value"

const result = {
  id: "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12",
  expected_revision: 0,
  employee_id: "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f",
  kind: "bonus" as const,
  period: { starts_on: "2026-04-01", ends_on: "2026-09-30" },
  paid_on: "2026-12-10",
  source: { name: "Example Payroll", reference: null },
  attendance: null,
  earnings: [
    { name: "Bonus", amount_yen: 300000 },
    { name: "Adjustment", amount_yen: -50000 },
  ],
  deductions: [{ name: "Income tax", amount_yen: 25000 }],
  employer_costs: [],
  gross_yen: 250000,
  deductions_yen: 25000,
  net_yen: 225000,
  status: "recorded" as const,
  reason: "Received",
}

test("合計が項目と合う結果だけを受け、給与には労働日数と時間を求める", () => {
  expect(new PayrollResultChangeValue(result).revision).toBe(1)
  for (const wrong of [
    { gross_yen: 300000 },
    { deductions_yen: 0 },
    { net_yen: 250000 },
    { kind: "salary" as const },
    { period: { starts_on: "2026-10-01", ends_on: "2026-09-30" } },
    { earnings: [result.earnings[0]!, { ...result.earnings[0]!, amount_yen: -50000 }] },
  ]) {
    expect(() => new PayrollResultChangeValue({ ...result, ...wrong })).toThrow()
  }
})

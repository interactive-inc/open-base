import { expect, test } from "vitest"
import { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"
import {
  billed,
  billingLineOf,
  billingPlanOf,
} from "@open-base/core/accounting/billing/test/billing-plan.test-support"

const create = (extra: Parameters<typeof billingPlanOf>[0]) =>
  new BillingPlanChangeValue(billingPlanOf(extra))

test("回の無い予定、0の総額、日の決まっていない回、期日より前に請求した回を受け、回を番号の順に並べる", () => {
  expect(create({ total_minor: 0, lines: [] }).lines).toEqual([])
  expect(
    create({
      lines: [
        billingLineOf(3, { billing_on: null, amount_minor: 0 }),
        billingLineOf(1, { due_on: "2027-04-30" }),
        billingLineOf(2, { ...billed, billed_on: "2027-04-01" }),
      ],
    }).lines.map((line) => line.number),
  ).toEqual([1, 2, 3])
})

test("回の数に上限を付けない", () => {
  const lines = Array.from({ length: 2000 }, (_, index) => billingLineOf(index + 1))
  expect(create({ total_minor: 600000000, lines }).lines).toHaveLength(2000)
})

test("重なる番号、請求する日より前の期日、請求済みと食い違う記録、負と端数の額、理由の無い版を断る", () => {
  for (const lines of [
    [billingLineOf(1), billingLineOf(1)],
    [billingLineOf(0)],
    [billingLineOf(1, { due_on: "2027-04-29" })],
    [billingLineOf(1, { status: "billed" })],
    [billingLineOf(1, { billed_on: "2027-04-30" })],
    [billingLineOf(1, { status: "cancelled", billed_on: "2027-04-30" })],
    [billingLineOf(1, { reference: "INV-001" })],
    [billingLineOf(1, { billing_on: "2027-02-30" })],
    [billingLineOf(1, { amount_minor: -1 })],
    [billingLineOf(1, { amount_minor: 0.5 })],
  ]) {
    expect(() => create({ lines })).toThrow()
  }
  for (const extra of [
    { total_minor: -1 },
    { currency: "jpy" },
    { name: " " },
    { reason: "" },
    { reason: "a".repeat(1001) },
  ]) {
    expect(() => create(extra)).toThrow()
  }
})

test("取り消していない回だけを合計し、安全な整数を超えても丸めない", () => {
  const huge = { amount_minor: Number.MAX_SAFE_INTEGER }
  expect(
    create({
      lines: [
        billingLineOf(1, huge),
        billingLineOf(2, { ...huge, ...billed }),
        billingLineOf(3, { ...huge, status: "cancelled" }),
      ],
    }).scheduledTotal,
  ).toBe(18014398509481982n)
})

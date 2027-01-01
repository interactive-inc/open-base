import { expect, test } from "vitest"
import { RevenueReconciliationValue } from "@open-base/core/accounting/revenue/domain/values/revenue-reconciliation.value"
import { UnprocessableError } from "@open-base/core/lib/errors"

const yen = { currency: "JPY", price_basis: "exclusive", recorded_minor: 2000 } as const

test("未計上の予定を除き、円の税抜の計上だけを仕訳と比較する", () => {
  const value = new RevenueReconciliationValue({
    totals: [yen, { ...yen, currency: "USD", recorded_minor: 0 }],
  })
  expect(value.compare(2000)).toMatchObject({ status: "matched", difference_minor: 0 })
  expect(value.compare(1000)).toMatchObject({ status: "difference", difference_minor: -1000 })
  for (const row of [
    { ...yen, currency: "USD" },
    { ...yen, price_basis: "inclusive" as const },
  ]) {
    expect(new RevenueReconciliationValue({ totals: [yen, row] }).compare(4000)).toEqual({
      status: "not_comparable",
      journal_minor: 4000,
      recorded_minor: null,
      difference_minor: null,
    })
  }
})

test("計上の合計または差額を正確に表せないときは照合結果を返さない", () => {
  const maximum = { ...yen, recorded_minor: Number.MAX_SAFE_INTEGER }
  expect(new RevenueReconciliationValue({ totals: [maximum, yen] }).compare(2000)).toBeInstanceOf(
    UnprocessableError,
  )
  expect(new RevenueReconciliationValue({ totals: [maximum] }).compare(-1)).toBeInstanceOf(
    UnprocessableError,
  )
})

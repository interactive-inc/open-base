import { expect, test } from "vitest"
import { InvoiceChangeValue } from "@open-base/core/accounting/invoice/domain/values/invoice-change.value"
import { draftOf } from "@open-base/core/accounting/invoice/test/invoice.test-support"

test("契約開始の応当日が無い月は末日を使い、翌月以降にずれを持ち越さない", () => {
  const cycle = (from: string, to: string, interval: "monthly" | "quarterly" | "yearly") =>
    new InvoiceChangeValue(
      draftOf({
        basis: {
          type: "contract",
          contract_id: crypto.randomUUID(),
          contract_revision: 1,
          period: { starts_on: from, ends_on: to },
        },
      }),
    ).billingCycle("2028-01-31", interval)
  expect(cycle("2028-02-28", "2028-02-28", "monthly")).toEqual({
    from: "2028-01-31",
    next: "2028-02-29",
  })
  expect(cycle("2028-02-29", "2028-03-30", "monthly")).toEqual({
    from: "2028-02-29",
    next: "2028-03-31",
  })
  expect(cycle("2028-02-29", "2028-03-31", "monthly")).toBeNull()
  expect(cycle("2028-04-30", "2028-07-30", "quarterly")).toEqual({
    from: "2028-04-30",
    next: "2028-07-31",
  })
  expect(cycle("2029-01-30", "2029-01-30", "yearly")).toEqual({
    from: "2028-01-31",
    next: "2029-01-31",
  })
})

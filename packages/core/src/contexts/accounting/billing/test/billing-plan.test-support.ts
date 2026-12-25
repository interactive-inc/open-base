import type { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"

type Fields = ConstructorParameters<typeof BillingPlanChangeValue>[0]
type Line = Fields["lines"][number]

/** 請求前の回。毎月の末日に請求し、翌月の末日を期日にする。 */
export function billingLineOf(number: number, extra: Partial<Line> = {}): Line {
  return {
    number,
    billing_on: "2027-04-30",
    due_on: "2027-05-31",
    amount_minor: 300000,
    status: "planned",
    billed_on: null,
    reference: null,
    ...extra,
  }
}

/** 税抜の100万円を、30万円と50万円の二回に分けた予定。20万円はまだ割り振っていない。 */
export function billingPlanOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Website renewal",
    basis: null,
    counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Holdings" },
    currency: "JPY",
    price_basis: "exclusive",
    total_minor: 1000000,
    lines: [
      billingLineOf(1),
      billingLineOf(2, { billing_on: null, due_on: null, amount_minor: 500000 }),
    ],
    change: { type: "planned" },
    reason: "Agreed with the customer",
    ...extra,
  }
}

/** 4月30日に請求した回。 */
export const billed = {
  status: "billed",
  billed_on: "2027-04-30",
  reference: "INV-001",
} as const

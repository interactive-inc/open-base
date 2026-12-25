import type { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"

type Fields = ConstructorParameters<typeof RevenueScheduleChangeValue>[0]
type Line = Fields["lines"][number]

/** まだ計上していない月。 */
export function revenueLineOf(month: string, extra: Partial<Line> = {}): Line {
  return { month, amount_minor: 300000, status: "planned", recorded_on: null, ...extra }
}

/** 税抜の100万円を、4月の30万円と5月の50万円に分けた予定。20万円はまだ割り振っていない。 */
export function revenueScheduleOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Website renewal",
    basis: null,
    counterparty: { id: crypto.randomUUID(), revision: 1, name: "Example Holdings" },
    currency: "JPY",
    price_basis: "exclusive",
    total_minor: 1000000,
    lines: [revenueLineOf("2027-04"), revenueLineOf("2027-05", { amount_minor: 500000 })],
    change: { type: "planned" },
    reason: "Agreed with the customer",
    ...extra,
  }
}

/** 4月30日に計上した月。 */
export const recorded = { status: "recorded", recorded_on: "2027-04-30" } as const

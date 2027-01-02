import { expect, test } from "vitest"
import { PaymentReconciliationService } from "@open-base/core/procurement/payment-request/domain/services/payment-reconciliation.service"
import { paymentRequestEntityOf } from "@open-base/core/procurement/payment-request/test/payment-request.test-support"

const service = new PaymentReconciliationService()
const first = crypto.randomUUID()
const second = crypto.randomUUID()
const payee = { name: "Example Supplier", counterparty: { id: crypto.randomUUID(), revision: 1 } }
const approved = {
  payee,
  purchase_ids: [first, second],
  status: "approved" as const,
  application_number: 1,
  due_on: "2027-05-10",
  amount_minor: 110_000,
  installments: [
    { due_on: "2027-05-10", amount_minor: 60_000 },
    { due_on: "2027-05-31", amount_minor: 50_000 },
  ],
}
const request = paymentRequestEntityOf(approved).version
const base = {
  id: first,
  revision: 4,
  status: "accepted",
  counterparty_id: payee.counterparty.id,
  total_minor: 60_000,
  single_payment: true,
  currency: "JPY",
  due_on: "2027-05-10",
  payments: [{ paid_on: "2027-05-12", amount_minor: 60_000, method: "bank_transfer" }],
}
const other = {
  ...base,
  id: second,
  total_minor: 50_000,
  single_payment: false,
  due_on: "2027-05-31",
  payments: [{ paid_on: "2027-05-08", amount_minor: 20_000, method: "bank_transfer" }],
}
const asOf = "2027-06-01"
const compare = (patch: Partial<typeof other> = {}) =>
  service.compare(
    request,
    new Map([
      [first, base],
      [second, { ...other, ...patch }],
    ]),
    asOf,
  )

test("複数の発注の実績を支払日順に合わせ、期日時点の不足を後の支払で消さない", () => {
  expect(compare()).toMatchObject({
    status: "partial",
    remaining_minor: 30_000,
    payments: [
      { paid_on: "2027-05-08", source: { record_id: second + ":1", revision: 4 } },
      { paid_on: "2027-05-12", source: { record_id: first + ":1", revision: 4 } },
    ],
    installments: [
      { paid_by_due_minor: 20_000, shortfall_minor: 40_000, remaining_minor: 0 },
      { paid_by_due_minor: 80_000, shortfall_minor: 30_000, remaining_minor: 30_000 },
    ],
    purchases: [
      { id: first, paid_late: true, overdue: false },
      { id: second, paid_late: false, overdue: true },
    ],
  })
})

test("別通貨、取消、相手の不一致、参照切れ、安全に集計できない額では残額を推測しない", () => {
  for (const [patch, reason] of [
    [{ currency: "USD" }, "currency_mismatch"],
    [{ status: "cancelled" }, "purchase_unavailable"],
    [{ counterparty_id: crypto.randomUUID() }, "purchase_unavailable"],
    [{ total_minor: Number.MAX_SAFE_INTEGER }, "amount_overflow"],
  ] as const) {
    const result = compare(patch)
    expect(result).toMatchObject({ status: "review", reason })
    expect(result).not.toHaveProperty("remaining_minor")
  }
  expect(service.compare(request, new Map(), asOf)).toMatchObject({
    reason: "purchase_unavailable",
  })
})

test("承認額との相違と過払いを人に示し、未承認、取消後、購買を指さない依頼は照合しない", () => {
  expect(compare({ total_minor: 52_000 })).toMatchObject({
    status: "review",
    reason: "amount_mismatch",
    ordered_minor: 112_000,
  })
  expect(
    compare({
      payments: [{ paid_on: "2027-05-16", amount_minor: 50_001, method: "bank_transfer" }],
    }),
  ).toMatchObject({
    status: "review",
    reason: "amount_mismatch",
    remaining_minor: -1,
  })
  for (const patch of [
    { status: "draft", application_number: null },
    { status: "voided", application_number: 2 },
    { purchase_ids: [] as string[] },
  ] as const) {
    const version = paymentRequestEntityOf({ ...approved, ...patch }).version
    expect(service.compare(version, new Map(), asOf)).toBeNull()
  }
})

test("単発払いで購買の記録が完了していれば、金額の不足を分割支払の途中と区別する", () => {
  expect(compare({ single_payment: true })).toMatchObject({
    status: "review",
    reason: "amount_mismatch",
    remaining_minor: 30_000,
  })
  expect(
    compare({
      single_payment: true,
      payments: [{ paid_on: "2027-05-10", amount_minor: 50_000, method: "cash" }],
    }),
  ).toMatchObject({ status: "settled", remaining_minor: 0 })
})

test("月初の支払予定を月末の別発注に重ねて充当せず、同じ期日の発注をまとめる", () => {
  const draft = paymentRequestEntityOf({
    ...approved,
    status: "draft",
    application_number: null,
  }).version
  const orders = new Map([
    [first, { ...base, payments: [] }],
    [second, { ...other, payments: [] }],
  ])
  expect(service.plan(draft, orders)).toMatchObject({
    status: "covered",
    deadlines: [{ shortfall_minor: 0 }, { shortfall_minor: 0 }],
  })
  orders.get(second)!.due_on = base.due_on
  expect(service.plan(draft, orders)).toMatchObject({
    status: "review",
    deadlines: [{ required_minor: 110000, scheduled_minor: 60000, shortfall_minor: 50000 }],
  })
  expect(service.plan(draft, new Map())).toMatchObject({ reason: "purchase_unavailable" })
})

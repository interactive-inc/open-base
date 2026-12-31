import { expect, test } from "vitest"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { BillingPlanEntity } from "@open-base/core/accounting/billing/domain/entities/billing-plan.entity"
import { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"
import {
  billed,
  billingLineOf,
  billingPlanOf,
} from "@open-base/core/accounting/billing/test/billing-plan.test-support"

type Fields = Parameters<typeof billingPlanOf>[0]

const today = "2027-04-30"

const refused = (code: string) => ({ constructor: ConflictError, code })

const open = (extra: Fields = {}) =>
  BillingPlanEntity.open(new BillingPlanChangeValue(billingPlanOf(extra)), today)

const opened = (extra: Fields = {}) => {
  const plan = open(extra)
  if (plan instanceof ApplicationError) {
    throw plan
  }
  return plan
}

/** 前の版の項目を写した次の版。 */
const change = (plan: BillingPlanEntity, extra: Fields, on = today) =>
  plan.change(
    new BillingPlanChangeValue({ ...plan.version, expected_revision: plan.revision, ...extra }),
    on,
  )

const revised = { change: { type: "revised" } } as const

test("最初の版は予定を立てる版だけで、途中から記録する取引の請求済みの回を含められる", () => {
  expect(open()).toMatchObject({
    revision: 1,
    billedMinor: 0,
    unscheduledMinor: 200000,
    isFullyBilled: false,
  })
  expect(open({ lines: [billingLineOf(1, billed), billingLineOf(2)] })).toMatchObject({
    billedMinor: 300000,
    unscheduledMinor: 400000,
  })
  for (const type of ["revised", "billed", "reopened"] as const) {
    expect(open({ change: { type } })).toMatchObject(refused("invalid_billing_plan_transition"))
  }
  expect(open({ expected_revision: 1 })).toMatchObject(refused("billing_plan_revision_conflict"))
})

test("取り消していない回の合計は、立てるときも直すときも総額を超えない", () => {
  const lines = [billingLineOf(1, { amount_minor: 600 }), billingLineOf(2, { amount_minor: 400 })]
  expect(open({ total_minor: 1000, lines })).toMatchObject({ unscheduledMinor: 0 })
  expect(open({ total_minor: 999, lines })).toMatchObject(refused("billing_plan_total_exceeded"))

  const plan = opened({ total_minor: 1000, lines })
  const third = billingLineOf(3, { amount_minor: 1 })
  expect(change(plan, { ...revised, lines: [...lines, third] })).toMatchObject(
    refused("billing_plan_total_exceeded"),
  )
  expect(change(plan, { ...revised, total_minor: 999 })).toMatchObject(
    refused("billing_plan_total_exceeded"),
  )
  // 取り消した回の額は、ほかの回に割り振れる。
  expect(
    change(plan, {
      ...revised,
      lines: [
        billingLineOf(1, { amount_minor: 600, status: "cancelled" }),
        billingLineOf(2, { amount_minor: 400 }),
        billingLineOf(3, { amount_minor: 600 }),
      ],
    }),
  ).toMatchObject({ revision: 2, unscheduledMinor: 0 })
})

test("請求済みにする版は、請求前の回だけを進め、ほかの内容を変えない", () => {
  const plan = opened({ lines: [billingLineOf(1), billingLineOf(2), billingLineOf(3)] })
  const bill = { change: { type: "billed" } } as const
  const next = change(plan, {
    ...bill,
    lines: [billingLineOf(1, billed), billingLineOf(2, billed), billingLineOf(3)],
  })
  expect(next).toMatchObject({ revision: 2, billedMinor: 600000 })

  for (const extra of [
    // どの回も進めない。
    {},
    {
      lines: [billingLineOf(1, { ...billed, amount_minor: 1 }), billingLineOf(2), billingLineOf(3)],
    },
    {
      lines: [
        billingLineOf(1, { ...billed, billing_on: "2027-05-01" }),
        billingLineOf(2),
        billingLineOf(3),
      ],
    },
    { lines: [billingLineOf(1, billed), billingLineOf(2)] },
    { lines: [billingLineOf(1, billed), billingLineOf(2), billingLineOf(3), billingLineOf(4)] },
    {
      lines: [
        billingLineOf(1, billed),
        billingLineOf(2, { status: "cancelled" }),
        billingLineOf(3),
      ],
    },
    { lines: [billingLineOf(1, billed), billingLineOf(2), billingLineOf(3)], total_minor: 2000000 },
    { lines: [billingLineOf(1, billed), billingLineOf(2), billingLineOf(3)], name: "Other" },
  ]) {
    expect(change(plan, { ...bill, ...extra })).toMatchObject(
      refused("invalid_billing_plan_transition"),
    )
  }

  const cancelled = opened({ lines: [billingLineOf(1, { status: "cancelled" })] })
  expect(change(cancelled, { ...bill, lines: [billingLineOf(1, billed)] })).toMatchObject(
    refused("invalid_billing_plan_transition"),
  )
})

test("請求済みの回は、請求前に戻すまで変えられない", () => {
  const plan = opened({ lines: [billingLineOf(1, billed), billingLineOf(2)] })
  const first = billingLineOf(1, billed)
  for (const lines of [
    [{ ...first, amount_minor: 1 }, billingLineOf(2)],
    [{ ...first, billing_on: "2027-04-01" }, billingLineOf(2)],
    [{ ...first, billed_on: "2027-04-01" }, billingLineOf(2)],
    [{ ...first, reference: "INV-002" }, billingLineOf(2)],
    [billingLineOf(1), billingLineOf(2)],
    [billingLineOf(1, { status: "cancelled" }), billingLineOf(2)],
    [billingLineOf(2)],
    // 直す版では、新しく請求済みにもしない。
    [first, billingLineOf(2, billed)],
    [first, billingLineOf(2), billingLineOf(3, billed)],
  ]) {
    expect(change(plan, { ...revised, lines })).toMatchObject(
      refused("billing_plan_billed_line_fixed"),
    )
  }
  // 請求済みの額の意味が変わるので、通貨と税の扱いも変えない。
  for (const extra of [{ currency: "USD" }, { price_basis: "inclusive" as const }]) {
    expect(change(plan, { ...revised, ...extra })).toMatchObject(
      refused("billing_plan_billed_line_fixed"),
    )
  }

  const reopen = { change: { type: "reopened" }, reason: "The invoice was voided" } as const
  expect(change(plan, { ...reopen, lines: [billingLineOf(1), billingLineOf(2)] })).toMatchObject({
    revision: 2,
    billedMinor: 0,
  })
  for (const lines of [
    [first, billingLineOf(2)],
    [billingLineOf(1, { amount_minor: 1 }), billingLineOf(2)],
    [billingLineOf(1, { status: "cancelled" }), billingLineOf(2)],
    [first, billingLineOf(2, billed)],
  ]) {
    expect(change(plan, { ...reopen, lines })).toMatchObject(
      refused("invalid_billing_plan_transition"),
    )
  }
})

test("請求前の回は直しても、取り消しても、取り消しを戻してもよいが、外せない", () => {
  const plan = opened()
  const next = change(plan, {
    ...revised,
    currency: "USD",
    price_basis: "inclusive",
    counterparty: { ...plan.version.counterparty, revision: 2, name: "Example Group" },
    lines: [
      billingLineOf(1, { status: "cancelled" }),
      billingLineOf(2, { billing_on: "2027-06-30", due_on: null, amount_minor: 1 }),
      billingLineOf(5),
    ],
  })
  if (next instanceof ApplicationError) {
    throw next
  }
  expect(next).toMatchObject({ revision: 2, version: { currency: "USD" } })
  expect(
    change(next, { ...revised, lines: [billingLineOf(1), billingLineOf(2), billingLineOf(5)] }),
  ).toMatchObject({ revision: 3 })
  expect(change(plan, { ...revised, lines: [billingLineOf(1)] })).toMatchObject(
    refused("billing_plan_line_missing"),
  )
})

test("元の記録と相手は、最初の版から変えられない", () => {
  const plan = opened()
  const order = { type: "order" as const, id: crypto.randomUUID() }
  for (const [from, extra] of [
    [plan, { basis: order }],
    [opened({ basis: order }), { basis: null }],
    [opened({ basis: order }), { basis: { ...order, type: "project" as const } }],
    [plan, { counterparty: { ...plan.version.counterparty, id: crypto.randomUUID() } }],
  ] as const) {
    expect(change(from, { ...revised, ...extra })).toMatchObject(
      refused("billing_plan_origin_fixed"),
    )
  }
  expect(change(plan, { ...revised, expected_revision: 0 })).toMatchObject(
    refused("billing_plan_revision_conflict"),
  )
  expect(change(plan, { change: { type: "planned" } })).toMatchObject(
    refused("invalid_billing_plan_transition"),
  )
})

test("請求した日は、記録する日より後にできない", () => {
  const tomorrow = { ...billed, billed_on: "2027-05-01" }
  expect(open({ lines: [billingLineOf(1, tomorrow)] })).toMatchObject(
    refused("billing_plan_billed_in_future"),
  )
  const plan = opened({ lines: [billingLineOf(1)] })
  const bill = { change: { type: "billed" }, lines: [billingLineOf(1, tomorrow)] } as const
  expect(change(plan, { ...bill, lines: [...bill.lines] })).toMatchObject(
    refused("billing_plan_billed_in_future"),
  )
  expect(change(plan, { ...bill, lines: [...bill.lines] }, "2027-05-01")).toMatchObject({
    revision: 2,
  })
})

test("全部を請求し終えたかは、割り振っていない額と請求前の回が残っていないかで決める", () => {
  const paid = billingLineOf(1, { ...billed, amount_minor: 1000000 })
  const isFullyBilled = (extra: Fields) => opened(extra).isFullyBilled
  expect(isFullyBilled({ lines: [paid] })).toBe(true)
  expect(isFullyBilled({ lines: [paid, billingLineOf(2, { status: "cancelled" })] })).toBe(true)
  expect(isFullyBilled({ lines: [paid, billingLineOf(2, { amount_minor: 0 })] })).toBe(false)
  expect(isFullyBilled({ lines: [paid], total_minor: 1000001 })).toBe(false)
  expect(isFullyBilled({ lines: [], total_minor: 0 })).toBe(false)
})

test("請求予定は取引と条件が一致した一回だけを交付でき、取消は同じ請求書だけに許す", () => {
  const basis = { type: "order", id: crypto.randomUUID() } as const
  const source = billingPlanOf({ basis })
  const plan = opened(source)
  const invoice = {
    id: crypto.randomUUID(),
    status: "issued",
    number: "INV-001",
    revisionOfPlan: plan.revision,
    line: 1,
    basis,
    counterpartyId: plan.version.counterparty.id,
    issuedOn: today,
    dueOn: "2027-05-31",
    priceBasis: "exclusive",
    amountMinor: 300000n,
  } as const
  expect(plan.afterInvoice({ ...invoice, status: "draft" }, today)).toBeNull()
  for (const mismatch of [
    { counterpartyId: crypto.randomUUID() },
    { basis: null },
    { basis: { ...basis, id: crypto.randomUUID() } },
    { basis: { ...basis, type: "contract" as const } },
    { issuedOn: "2027-04-29" },
    { dueOn: "2027-06-01" },
    { priceBasis: "inclusive" as const },
    { amountMinor: 300001n },
  ]) {
    expect(plan.afterInvoice({ ...invoice, ...mismatch }, today)).toMatchObject(
      refused("billing_plan_invoice_mismatch"),
    )
  }
  expect(opened({ ...source, currency: "USD" }).afterInvoice(invoice, today)).toMatchObject(
    refused("billing_plan_invoice_mismatch"),
  )
  expect(plan.afterInvoice(invoice, "2027-04-29")).toMatchObject(
    refused("billing_plan_billed_in_future"),
  )
  expect(plan.afterInvoice({ ...invoice, line: 4 }, today)).toMatchObject(
    refused("billing_plan_line_unavailable"),
  )
  const posted = plan.afterInvoice(invoice, today)
  if (!(posted instanceof BillingPlanEntity)) {
    throw new Error("Expected a billed installment")
  }
  expect(posted.billedMinor).toBe(300000)
  expect(posted.afterInvoice(invoice, today)).toMatchObject(
    refused("billing_plan_revision_conflict"),
  )
  expect(posted.afterInvoice({ ...invoice, revisionOfPlan: posted.revision }, today)).toMatchObject(
    refused("billing_plan_line_unavailable"),
  )
  expect(
    posted.afterInvoice({ ...invoice, id: crypto.randomUUID(), status: "voided" }, today),
  ).toMatchObject(refused("billing_plan_line_unavailable"))
  expect(change(posted, { lines: plan.version.lines, change: { type: "reopened" } })).toMatchObject(
    refused("billing_plan_invoice_fixed"),
  )
  expect(open({ ...source, lines: posted.version.lines })).toMatchObject(
    refused("billing_plan_invoice_fixed"),
  )
  expect(change(plan, { lines: posted.version.lines, change: { type: "billed" } })).toMatchObject(
    refused("billing_plan_invoice_fixed"),
  )
  // 日の決まっていない二回目は当日の請求を受ける。一回目の取消では二回目の記録を変えない。
  const second = posted.afterInvoice(
    {
      ...invoice,
      id: crypto.randomUUID(),
      number: null,
      revisionOfPlan: 2,
      line: 2,
      amountMinor: 500000n,
    },
    today,
  )
  if (!(second instanceof BillingPlanEntity)) {
    throw new Error("Expected the second installment")
  }
  const voided = second.afterInvoice({ ...invoice, status: "voided" }, today)
  expect(voided).toMatchObject({
    revision: 4,
    billedMinor: 500000,
    version: { lines: [plan.version.lines[0], second.version.lines[1]] },
  })
})

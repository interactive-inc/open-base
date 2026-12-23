import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InvoicePaymentEntity } from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"
import { customer } from "@open-base/core/accounting/invoice/test/invoice.test-support"

type Fields = ConstructorParameters<typeof PaymentChangeValue>[0]
type Target = Parameters<InvoicePaymentEntity["change"]>[1][number]

function changed(
  previous: InvoicePaymentEntity | null,
  fields: Fields,
  targets: readonly Target[],
) {
  const command = new PaymentChangeValue(fields)
  return previous ? previous.change(command, targets) : InvoicePaymentEntity.open(command, targets)
}

function accepted(fields: Fields) {
  try {
    return new PaymentChangeValue(fields) instanceof PaymentChangeValue
  } catch {
    return false
  }
}

function targetOf(outstanding: number, extra: Partial<Target> = {}) {
  return {
    id: crypto.randomUUID(),
    kind: "invoice",
    status: "issued",
    counterparty_id: customer.id,
    outstanding_minor: outstanding,
    ...extra,
  } satisfies Target
}

function paymentOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    counterparty: customer,
    received_on: "2027-05-10",
    amount_minor: 10000,
    method: "bank_transfer",
    reference: "Transfer 1",
    allocations: [],
    status: "active",
    change: { type: "recorded" },
    reason: "Received",
    ...extra,
  }
}

function recorded(command: Fields, targets: Target[]) {
  const entity = changed(null, command, targets)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

test("一部の入金は残りより少なく消し込み、払い過ぎは消し込んでいない額として残す", () => {
  const target = targetOf(11000)
  const partial = recorded(
    paymentOf({ amount_minor: 5000, allocations: [{ invoice_id: target.id, amount_minor: 5000 }] }),
    [target],
  )
  expect(partial.version.allocatedMinor).toBe(5000)
  expect(partial.version.unappliedMinor).toBe(0)
  expect(partial.checksCounterparty).toBe(true)
  const over = recorded(
    paymentOf({
      amount_minor: 12000,
      allocations: [{ invoice_id: target.id, amount_minor: 11000 }],
    }),
    [target],
  )
  expect(over.version.allocatedMinor).toBe(11000)
  expect(over.version.unappliedMinor).toBe(1000)
  const unallocated = recorded(paymentOf(), [])
  expect(unallocated.version.allocatedMinor).toBe(0)
  expect(unallocated.version.unappliedMinor).toBe(10000)
})

test("一件の入金を複数の請求書に分けて消し込み、どの請求書でも残りを超えない", () => {
  const first = targetOf(6000)
  const second = targetOf(4000)
  const command = paymentOf({
    allocations: [
      { invoice_id: first.id, amount_minor: 6000 },
      { invoice_id: second.id, amount_minor: 4000 },
    ],
  })
  expect(recorded(command, [first, second]).version.unappliedMinor).toBe(0)
  expect(changed(null, command, [first, { ...second, outstanding_minor: 3999 }])).toMatchObject({
    constructor: ConflictError,
    code: "invoice_overallocated",
  })
  const exceeding = {
    ...command,
    allocations: [
      { invoice_id: first.id, amount_minor: 6000 },
      { invoice_id: second.id, amount_minor: 4001 },
    ],
  }
  expect(accepted(exceeding)).toBe(false)
  const duplicated = {
    ...command,
    allocations: [
      { invoice_id: first.id, amount_minor: 1 },
      { invoice_id: first.id, amount_minor: 1 },
    ],
  }
  expect(accepted(duplicated)).toBe(false)
})

test("消し込む先は同じ相手に交付して取り消していない請求書だけ", () => {
  for (const target of [
    targetOf(1000, { status: "draft" }),
    targetOf(1000, { status: "voided" }),
    targetOf(1000, { kind: "return" }),
    targetOf(1000, { counterparty_id: crypto.randomUUID() }),
  ]) {
    const command = paymentOf({ allocations: [{ invoice_id: target.id, amount_minor: 1000 }] })
    expect(changed(null, command, [target])).toMatchObject({
      constructor: ConflictError,
      code: "invoice_allocation_invalid",
    })
  }
  const missing = paymentOf({
    allocations: [{ invoice_id: crypto.randomUUID(), amount_minor: 1000 }],
  })
  expect(changed(null, missing, [])).toMatchObject({
    constructor: ConflictError,
    code: "invoice_allocation_invalid",
  })
})

test("記録した入金は受け取った事実を変えず、消し込みのやり直しと取消だけを受ける", () => {
  const target = targetOf(10000)
  const payment = recorded(paymentOf(), [target])
  const command = payment.version
  const reallocate: Fields = {
    ...command,
    expected_revision: 1,
    allocations: [{ invoice_id: target.id, amount_minor: 10000 }],
    change: { type: "reallocated" },
  }
  const reallocated = changed(payment, reallocate, [target])
  if (reallocated instanceof ApplicationError) {
    throw reallocated
  }
  expect(reallocated.version.allocatedMinor).toBe(10000)
  expect(reallocated.checksCounterparty).toBe(false)
  expect(changed(payment, { ...reallocate, amount_minor: 11000 }, [target])).toMatchObject({
    constructor: ConflictError,
    code: "invalid_invoice_payment_transition",
  })
  expect(changed(payment, { ...reallocate, received_on: "2027-05-11" }, [target])).toMatchObject({
    constructor: ConflictError,
    code: "invalid_invoice_payment_transition",
  })
  expect(changed(payment, { ...reallocate, change: { type: "recorded" } }, [target])).toMatchObject(
    { constructor: ConflictError, code: "invalid_invoice_payment_transition" },
  )
  expect(changed(payment, { ...reallocate, expected_revision: 0 }, [])).toMatchObject({
    constructor: ConflictError,
    code: "invoice_payment_revision_conflict",
  })
  const voiding = {
    ...command,
    expected_revision: 1,
    status: "voided",
    change: { type: "voided" },
  } as const
  const voided = changed(payment, voiding, [])
  if (voided instanceof ApplicationError) {
    throw voided
  }
  expect(voided.version.unappliedMinor).toBe(10000)
  expect(
    accepted({
      ...voiding,
      allocations: [{ invoice_id: target.id, amount_minor: 1 }],
    }),
  ).toBe(false)
  expect(changed(voided, { ...voiding, expected_revision: 2 }, [])).toMatchObject({
    constructor: ConflictError,
    code: "invoice_payment_final",
  })
})

test("入金の変更は検証済みの明細を保持し、入力の配列を変更しても影響を受けない", () => {
  const input = paymentOf()
  const change = new PaymentChangeValue(input)
  input.allocations.push({ invoice_id: crypto.randomUUID(), amount_minor: 100 })
  expect(change.id).toBe(input.id)
  expect(change.allocations).toEqual([])
  expect(Object.isFrozen(change)).toBe(true)
  expect(() => new PaymentChangeValue(paymentOf({ amount_minor: 0 }))).toThrow()
})

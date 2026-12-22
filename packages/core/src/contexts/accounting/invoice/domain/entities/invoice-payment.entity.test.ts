import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import {
  type InvoiceReceivableTarget,
  InvoicePaymentEntity,
} from "@open-base/core/accounting/invoice/domain/entities/invoice-payment.entity"
import { PaymentChangeValue } from "@open-base/core/accounting/invoice/domain/values/payment-change.value"
import { customer } from "@open-base/core/accounting/invoice/test/invoice.test-support"

function targetOf(outstanding: number, extra: Partial<InvoiceReceivableTarget> = {}) {
  return {
    id: crypto.randomUUID(),
    kind: "invoice",
    status: "issued",
    counterparty_id: customer.id,
    outstanding_minor: outstanding,
    ...extra,
  } satisfies InvoiceReceivableTarget
}

function paymentOf(extra: Partial<PaymentChangeValue> = {}): Readonly<PaymentChangeValue> {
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

function recorded(command: Readonly<PaymentChangeValue>, targets: InvoiceReceivableTarget[]) {
  const entity = InvoicePaymentEntity.change(null, command, targets)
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
  expect(partial.toSnapshot()).toMatchObject({
    allocated_minor: 5000,
    unapplied_minor: 0,
  })
  expect(partial.checksCounterparty).toBe(true)
  const over = recorded(
    paymentOf({
      amount_minor: 12000,
      allocations: [{ invoice_id: target.id, amount_minor: 11000 }],
    }),
    [target],
  )
  expect(over.toSnapshot()).toMatchObject({
    allocated_minor: 11000,
    unapplied_minor: 1000,
  })
  const unallocated = recorded(paymentOf(), [])
  expect(unallocated.toSnapshot()).toMatchObject({
    allocated_minor: 0,
    unapplied_minor: 10000,
  })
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
  expect(recorded(command, [first, second]).unappliedMinor).toBe(0)
  expect(
    InvoicePaymentEntity.change(null, command, [first, { ...second, outstanding_minor: 3999 }]),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_overallocated" })
  const exceeding = {
    ...command,
    allocations: [
      { invoice_id: first.id, amount_minor: 6000 },
      { invoice_id: second.id, amount_minor: 4001 },
    ],
  }
  expect(PaymentChangeValue.schema.safeParse(exceeding).success).toBe(false)
  const duplicated = {
    ...command,
    allocations: [
      { invoice_id: first.id, amount_minor: 1 },
      { invoice_id: first.id, amount_minor: 1 },
    ],
  }
  expect(PaymentChangeValue.schema.safeParse(duplicated).success).toBe(false)
})

test("消し込む先は同じ相手に交付して取り消していない請求書だけ", () => {
  for (const target of [
    targetOf(1000, { status: "draft" }),
    targetOf(1000, { status: "voided" }),
    targetOf(1000, { kind: "return" }),
    targetOf(1000, { counterparty_id: crypto.randomUUID() }),
  ]) {
    const command = paymentOf({ allocations: [{ invoice_id: target.id, amount_minor: 1000 }] })
    expect(InvoicePaymentEntity.change(null, command, [target])).toMatchObject({
      constructor: ConflictError,
      code: "invoice_allocation_invalid",
    })
  }
  const missing = paymentOf({
    allocations: [{ invoice_id: crypto.randomUUID(), amount_minor: 1000 }],
  })
  expect(InvoicePaymentEntity.change(null, missing, [])).toMatchObject({
    constructor: ConflictError,
    code: "invoice_allocation_invalid",
  })
})

test("記録した入金は受け取った事実を変えず、消し込みのやり直しと取消だけを受ける", () => {
  const target = targetOf(10000)
  const payment = recorded(paymentOf(), [target]).toSnapshot()
  const command = InvoicePaymentEntity.commandOf(payment)
  const reallocate: Readonly<PaymentChangeValue> = {
    ...command,
    expected_revision: 1,
    allocations: [{ invoice_id: target.id, amount_minor: 10000 }],
    change: { type: "reallocated" },
  }
  const reallocated = InvoicePaymentEntity.change(payment, reallocate, [target])
  if (reallocated instanceof ApplicationError) {
    throw reallocated
  }
  expect(reallocated.allocatedMinor).toBe(10000)
  expect(reallocated.checksCounterparty).toBe(false)
  expect(
    InvoicePaymentEntity.change(payment, { ...reallocate, amount_minor: 11000 }, [target]),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_payment_transition" })
  expect(
    InvoicePaymentEntity.change(payment, { ...reallocate, received_on: "2027-05-11" }, [target]),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_payment_transition" })
  expect(
    InvoicePaymentEntity.change(payment, { ...reallocate, change: { type: "recorded" } }, [target]),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_invoice_payment_transition" })
  expect(
    InvoicePaymentEntity.change(payment, { ...reallocate, expected_revision: 0 }, []),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_payment_revision_conflict" })
  const voiding = {
    ...command,
    expected_revision: 1,
    status: "voided",
    change: { type: "voided" },
  } as const
  const voided = InvoicePaymentEntity.change(payment, voiding, [])
  if (voided instanceof ApplicationError) {
    throw voided
  }
  expect(voided.unappliedMinor).toBe(10000)
  expect(
    PaymentChangeValue.schema.safeParse({
      ...voiding,
      allocations: [{ invoice_id: target.id, amount_minor: 1 }],
    }).success,
  ).toBe(false)
  expect(
    InvoicePaymentEntity.change(voided.toSnapshot(), { ...voiding, expected_revision: 2 }, []),
  ).toMatchObject({ constructor: ConflictError, code: "invoice_payment_final" })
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

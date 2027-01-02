import { expect, test } from "vitest"
import { PaymentRequestChangeValue } from "@open-base/core/procurement/payment-request/domain/values/payment-request-change.value"
import {
  invoiceFileOf,
  payeeAccountOf,
  paymentRequestOf,
  transferTo,
} from "@open-base/core/procurement/payment-request/test/payment-request.test-support"

const versionOf = (extra: Parameters<typeof paymentRequestOf>[0]) =>
  new PaymentRequestChangeValue(paymentRequestOf(extra))

const counterparty = { id: crypto.randomUUID(), revision: 1 }

test("名前だけの相手、証憑の無い下書き、先の日付の請求書を受ける", () => {
  expect(versionOf({ evidence: [] })).toMatchObject({ revision: 1, isActive: true })
  expect(versionOf({ issued_on: "2099-12-31", due_on: "2099-01-31" })).toMatchObject({
    issued_on: "2099-12-31",
  })
})

test("額は正の整数だけで、必須の項目を空にできない", () => {
  for (const extra of [
    { amount_minor: 0 },
    { amount_minor: -1 },
    { amount_minor: 0.5 },
    { currency: "yen" },
    { name: " " },
    { payee: { name: "", counterparty: null } },
    { due_on: "2027-02-30" },
    { reason: "" },
  ]) {
    expect(() => versionOf(extra)).toThrow()
  }
})

test("口座と購買は取引先を指した依頼だけが指し、口座は振り込む依頼だけが指す", () => {
  const transfer = transferTo(payeeAccountOf())
  expect(versionOf(transfer)).toMatchObject(transfer)
  expect(() =>
    versionOf({ ...transfer, payee: { name: "Example Supplier", counterparty: null } }),
  ).toThrow("inconsistent request")
  // 引き落としの依頼に振込先が付くと、引き落とされた後に振り込んでしまう。
  for (const method of ["account_transfer", "cash", null] as const) {
    expect(() => versionOf({ ...transfer, method })).toThrow("inconsistent request")
  }

  const purchase = crypto.randomUUID()
  const payee = { name: "Example Supplier", counterparty }
  expect(versionOf({ payee, purchase_ids: [purchase] })).toMatchObject({ purchase_ids: [purchase] })
  expect(() => versionOf({ purchase_ids: [purchase] })).toThrow("inconsistent request")
  expect(() => versionOf({ payee, purchase_ids: [purchase, purchase] })).toThrow(
    "inconsistent request",
  )
})

test("同じ証憑を二度載せず、受け取った日が今日より後の証憑を見分ける", () => {
  const file = invoiceFileOf()
  expect(() =>
    versionOf({ evidence: [file, { ...file, attachment_id: crypto.randomUUID() }] }),
  ).toThrow("inconsistent request")
  expect(() =>
    versionOf({ evidence: [file, invoiceFileOf({ attachment_id: file.attachment_id })] }),
  ).toThrow("inconsistent request")

  const version = versionOf({ evidence: [file, invoiceFileOf({ received_on: "2027-05-01" })] })
  expect(version.hasEvidenceReceivedAfter("2027-04-30")).toBe(true)
  expect(version.hasEvidenceReceivedAfter("2027-05-01")).toBe(false)
})

test("承認の番号は、承認と取り消しの版だけが必ず持つ", () => {
  for (const status of ["approved", "voided"] as const) {
    expect(versionOf({ status, application_number: 7 })).toMatchObject({ status })
    expect(() => versionOf({ status })).toThrow("inconsistent request")
  }

  for (const status of ["draft", "discarded"] as const) {
    expect(versionOf({ status })).toMatchObject({ status })
    expect(() => versionOf({ status, application_number: 7 })).toThrow("inconsistent request")
  }
})

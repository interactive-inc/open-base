import { expect, test } from "vitest"
import { SignatureChangeValue } from "@open-base/core/contract/signature/domain/values/signature-change.value"
import {
  cancelledAfter,
  completedAfter,
  documentOf,
  sentAfter,
  signatureOf,
} from "@open-base/core/contract/signature/test/signature.test-support"

type Fields = ReturnType<typeof signatureOf>

const prepared = signatureOf()
const sent = sentAfter(prepared)
const completed = completedAfter(sent)
const subject = { type: "contract", id: crypto.randomUUID(), revision: 1 } as const

test("準備は宛先も書類も決まる前から受け、件数で断らない", () => {
  const many = Array.from({ length: 200 }, (_, index) => index)
  for (const fields of [
    { ...prepared, signers: [] },
    // 一人が二つの会社を代表して署名する。
    { ...prepared, signers: [prepared.signers[0]!, prepared.signers[0]!] },
    {
      ...prepared,
      subject,
      signers: many.map((index) => ({
        name: `Signer ${index}`,
        contact: { id: crypto.randomUUID(), revision: 1 },
        signed_on: null,
      })),
      documents: many.map(() => documentOf("original", "a")),
    },
    cancelledAfter({ ...prepared, signers: [] }),
    sent,
    cancelledAfter(sent),
  ] satisfies Fields[]) {
    expect(new SignatureChangeValue(fields)).toMatchObject({ status: fields.status })
  }
})

test("締結した版は、外の書類か、書類か、指す先のどれかがあれば、送った日が分からなくても受ける", () => {
  const paper = { ...completed, external_document: null, sent_on: null }
  const undated = paper.signers.map((signer) => ({ ...signer, signed_on: null }))
  for (const extra of [
    { external_document: sent.external_document },
    { documents: [documentOf("signed", "b")] },
    { subject, signers: undated },
  ]) {
    expect(new SignatureChangeValue({ ...paper, ...extra }).completed_on).toBe("2027-04-03")
  }
  expect(() => new SignatureChangeValue(paper)).toThrow("inconsistent signature")
})

test("状態に合わない項目と、順番の合わない日を断る", () => {
  const signedOn = (day: string) => [{ name: "Alex Example", contact: null, signed_on: day }]
  for (const fields of [
    { ...prepared, sent_on: "2027-04-01" },
    { ...prepared, external_document: sent.external_document },
    { ...prepared, external_document: sent.external_document, sent_on: "2027-04-01" },
    { ...prepared, completed_on: "2027-04-03" },
    { ...prepared, signers: completed.signers },
    { ...prepared, documents: [documentOf("signed", "a")] },
    { ...sent, sent_on: null },
    { ...sent, external_document: null },
    { ...sent, external_document: null, sent_on: null },
    { ...sent, signers: [] },
    { ...sent, documents: [documentOf("signed", "a")] },
    { ...cancelledAfter(sent), sent_on: null },
    { ...cancelledAfter(sent), completed_on: "2027-04-03" },
    { ...completed, completed_on: null },
    { ...completed, signers: [] },
    { ...completed, completed_on: "2027-03-31", signers: prepared.signers },
    { ...completed, signers: signedOn("2027-03-31") },
    { ...completed, signers: signedOn("2027-04-04") },
  ] satisfies Fields[]) {
    expect(() => new SignatureChangeValue(fields)).toThrow("inconsistent signature")
  }
})

test("外の書類の ID は、前後の空白を除き、見た目で区別できない字を断る", () => {
  const of = (id: string) =>
    new SignatureChangeValue({ ...sent, external_document: { service: "Signing service", id } })
  expect(of(" https://example.com/documents/A-1?v=2 ").external_document).toEqual({
    service: "Signing service",
    id: "https://example.com/documents/A-1?v=2",
  })
  for (const id of ["", "doc 1", "doc‐1", "doc-1\u200b", "ｄｏｃ-1", "a".repeat(201)]) {
    expect(() => of(id)).toThrow()
  }
})

test("金額と通貨を組で記録し、金額の無い書類は両方を空欄にする", () => {
  const transaction = {
    on: "2027-04-03",
    currency: "JPY",
    amount_minor: 0,
    counterparty_name: "Seller",
  }
  const version = (changes: Partial<NonNullable<Fields["transaction"]>>) =>
    new SignatureChangeValue({ ...completed, transaction: { ...transaction, ...changes } })
  expect(version({}).transaction).toEqual(transaction)
  expect(version({ currency: null, amount_minor: null }).transaction?.amount_minor).toBeNull()
  for (const changes of [
    { currency: null },
    { currency: "jpy" },
    { amount_minor: null },
    { amount_minor: 1.1 },
    { counterparty_name: "" },
    { on: "2027-04-31" },
  ]) {
    expect(() => version(changes)).toThrow()
  }
})

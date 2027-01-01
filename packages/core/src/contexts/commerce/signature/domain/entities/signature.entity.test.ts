import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { SignatureEntity } from "@open-base/core/commerce/signature/domain/entities/signature.entity"
import { SignatureChangeValue } from "@open-base/core/commerce/signature/domain/values/signature-change.value"
import {
  cancelledAfter,
  completedAfter,
  documentOf,
  sentAfter,
  signatureOf,
} from "@open-base/core/commerce/signature/test/signature.test-support"

type Fields = ReturnType<typeof signatureOf>

const today = "2027-04-10"
const original = documentOf("original", "a")
const signed = documentOf("signed", "b")
const prepared = signatureOf({
  subject: { type: "contract", id: crypto.randomUUID(), revision: 1 },
  documents: [original],
})
const sent = sentAfter(prepared)
const completed = completedAfter(sent)
const filed = { ...completed, expected_revision: 3, documents: [original, signed] }

const open = (fields: Fields) => SignatureEntity.open(new SignatureChangeValue(fields), today)
const change = (previous: Fields, next: Fields) =>
  new SignatureEntity({
    version: new SignatureChangeValue({ expires_on: null, transaction: null, ...previous }),
    addedDocuments: [],
  }).change(new SignatureChangeValue(next), today)
const refused = (code: string) => ({ constructor: ConflictError, code })

test("最初の版は、準備か、済んだ署名の締結だけを受け、書類を全て足す", () => {
  expect(open(prepared)).toMatchObject({ revision: 1, addedDocuments: [original] })
  const finished = { ...completed, documents: [signed], expected_revision: 0 }
  expect(open(finished)).toMatchObject({ revision: 1, addedDocuments: [signed] })
  for (const status of [sent, cancelledAfter(sent), cancelledAfter(prepared)]) {
    expect(open({ ...status, expected_revision: 0 })).toMatchObject(
      refused("signature_not_prepared"),
    )
  }
  expect(open({ ...prepared, expected_revision: 1 })).toMatchObject(
    refused("signature_revision_conflict"),
  )
})

test("準備、送付、締結の順に進み、送る前と送った後に取り消せる", () => {
  for (const [previous, next] of [
    [prepared, sent],
    [prepared, cancelledAfter(prepared)],
    [sent, completed],
    [sent, cancelledAfter(sent)],
    [completed, filed],
  ] as const) {
    expect(change(previous, next)).toMatchObject({ revision: next.expected_revision + 1 })
  }
})

test("順番が入れ替わって届いた結果と、二度目に届いた結果を、いまの状態の符号で断る", () => {
  const cancelled = cancelledAfter(sent)
  const after = (previous: Fields, next: Fields) => ({
    ...next,
    expected_revision: previous.expected_revision + 1,
  })
  for (const [previous, next, code] of [
    // 送ったことを記録する前に届いた締結。
    [prepared, completedAfter(sentAfter(prepared)), "signature_not_sent"],
    // 二重の送信と、送った後の準備への戻し。
    [sent, sent, "signature_already_sent"],
    [
      sent,
      { ...sent, external_document: { service: "Signing service", id: "doc-2" } },
      "signature_already_sent",
    ],
    [sent, prepared, "signature_already_sent"],
    // 二度届いた締結と、締結より後に届いた送付と取り消し。
    [completed, completed, "signature_completed"],
    [completed, sent, "signature_completed"],
    [completed, cancelled, "signature_completed"],
    [completed, prepared, "signature_completed"],
    // 取り消しの後の結果。
    [cancelled, completed, "signature_cancelled"],
    [cancelled, cancelled, "signature_cancelled"],
    [cancelled, prepared, "signature_cancelled"],
  ] as const) {
    expect(change(previous, after(previous, next))).toMatchObject(refused(code))
  }
  // 前の版を読んだまま送り直した結果。
  expect(change(sent, sent)).toMatchObject(refused("signature_revision_conflict"))
})

test("準備の間は、題、指す先、宛先、書類を差し替えられ、前の版に無い書類だけを足す", () => {
  const replaced = documentOf("original", "c")
  const next = signatureOf({
    id: prepared.id,
    expected_revision: 1,
    name: "Revised agreement",
    signers: [{ name: "Sam Example", contact: null, signed_on: null }],
    documents: [replaced, original],
  })
  expect(change(prepared, next)).toMatchObject({
    revision: 2,
    version: { subject: null, documents: [replaced, original] },
    addedDocuments: [replaced],
  })
  expect(change(prepared, { ...next, documents: [] })).toMatchObject({ addedDocuments: [] })
})

test("準備の後は、題、指す先、宛先、書類を、どの版でも差し替えられない", () => {
  const signer = { name: "Sam Example", contact: null, signed_on: null }
  const contact = { id: crypto.randomUUID(), revision: 1 }
  for (const [previous, next] of [
    [prepared, sent],
    [prepared, cancelledAfter(prepared)],
    [sent, completed],
    [sent, cancelledAfter(sent)],
    [completed, filed],
  ] as const) {
    for (const extra of [
      { name: "Other agreement" },
      { subject: null },
      { subject: { ...prepared.subject!, revision: 2 } },
      { signers: [...next.signers, signer] },
      { signers: next.signers.toReversed() },
      { signers: next.signers.map((item) => ({ ...item, contact })) },
      { documents: [documentOf("original", "d"), ...next.documents.slice(1)] },
      { documents: [...next.documents, documentOf("original", "d")] },
      ...(next.documents.length > 1 ? [{ documents: [signed] }] : [{ documents: [] }]),
    ]) {
      expect(change(previous, { ...next, ...extra })).toMatchObject(
        refused("signature_content_fixed"),
      )
    }
  }
})

test("送った先と日は送った版だけで、締結の日と署名した日は締結した版だけで決める", () => {
  const elsewhere = { service: "Other service", id: "doc-2" }
  for (const [previous, next] of [
    [prepared, { ...cancelledAfter(prepared), external_document: elsewhere, sent_on: today }],
    [sent, { ...completed, external_document: elsewhere }],
    [sent, { ...completed, sent_on: "2027-04-02" }],
    [sent, { ...cancelledAfter(sent), sent_on: "2027-04-02" }],
    [completed, { ...filed, external_document: elsewhere }],
    [completed, { ...filed, completed_on: "2027-04-04" }],
    [completed, { ...filed, signers: prepared.signers }],
  ] as const) {
    expect(change(previous, next)).toMatchObject(refused("signature_content_fixed"))
  }
})

test("期限は、省くと前の版から引き継ぎ、送るまで替えられ、送った後は変えられず、過ぎてからは送れない", () => {
  const dated = { ...prepared, expires_on: "2027-04-30" }
  expect(open(prepared)).toMatchObject({ version: { expires_on: null } })
  expect(open(dated)).toMatchObject({ version: { expires_on: "2027-04-30" } })
  for (const [expires_on, kept] of [
    [undefined, "2027-04-30"],
    [null, null],
    // 送った日のうちに署名してもらう。
    ["2027-04-01", "2027-04-01"],
  ] as const) {
    expect(change(dated, { ...sent, expires_on })).toMatchObject({ version: { expires_on: kept } })
  }
  for (const [previous, next] of [
    [sent, completed],
    [sent, cancelledAfter(sent)],
    [completed, filed],
  ] as const) {
    const held = { ...previous, expires_on: "2027-04-30" }
    expect(change(held, next)).toMatchObject({ version: { expires_on: "2027-04-30" } })
    for (const expires_on of ["2027-05-01", null]) {
      expect(change(held, { ...next, expires_on })).toMatchObject(
        refused("signature_content_fixed"),
      )
    }
  }
  expect(change({ ...prepared, expires_on: "2027-03-31" }, sent)).toMatchObject(
    refused("signature_sent_after_expiry"),
  )
})

test("締結の時と後に、返ってきた原本を足せるが、同じ中身の原本は二度足さない", () => {
  expect(change(sent, { ...completed, documents: [original, signed] })).toMatchObject({
    addedDocuments: [signed],
  })
  const certificate = documentOf("signed", "c")
  expect(
    change(filed, { ...filed, expected_revision: 4, documents: [original, signed, certificate] }),
  ).toMatchObject({ revision: 5, addedDocuments: [certificate] })
  // 同じ結果が二度届き、同じ原本を別の添付として預け直した。
  expect(
    change(filed, {
      ...filed,
      expected_revision: 4,
      documents: [original, signed, { ...signed, attachment_id: crypto.randomUUID() }],
    }),
  ).toMatchObject(refused("signature_document_repeated"))
  expect(
    open(signatureOf({ documents: [original, { ...original, file_name: "copy.pdf" }] })),
  ).toMatchObject(refused("signature_document_repeated"))
})

test("送った日と締結の日は、記録する日より後にしない", () => {
  for (const [on, revision] of [
    [today, 1],
    ["2027-04-11", null],
  ] as const) {
    const expected = revision ? {} : refused("signature_dated_in_future")
    const signers = prepared.signers
    expect(open({ ...completed, expected_revision: 0, completed_on: on })).toMatchObject(expected)
    expect(change(prepared, { ...sent, sent_on: on })).toMatchObject(expected)
    expect(change(sent, { ...completed, signers, completed_on: on })).toMatchObject(expected)
  }
})

test("送付・締結・取り消し後も検索項目だけは補い、訂正できる。署名の事実と書類は変えられない", () => {
  const transaction = {
    on: "2027-04-03",
    currency: "JPY",
    amount_minor: 100,
    counterparty_name: "Seller",
  }
  for (const previous of [sent, completed, cancelledAfter(sent)]) {
    const indexed = {
      ...previous,
      transaction,
      reason: "Added index",
      expected_revision: previous.expected_revision + 1,
    }
    expect(change(previous, indexed)).toMatchObject({
      version: { transaction },
      addedDocuments: [],
    })
    for (const changes of [
      { name: "Another title" },
      { signers: previous.signers.toReversed() },
      { subject: null },
      { sent_on: "2027-03-31" },
      { documents: [] },
      { external_document: { service: "Signing service", id: "new" } },
    ]) {
      expect(change(previous, { ...indexed, ...changes })).toBeInstanceOf(ConflictError)
    }
    const correction = {
      ...indexed,
      transaction: { ...transaction, amount_minor: 110 },
      expected_revision: indexed.expected_revision + 1,
      reason: "Corrected amount",
    }
    expect(change(indexed, correction)).toMatchObject({
      version: { transaction: correction.transaction },
      addedDocuments: [],
    })
    expect(change(indexed, { ...correction, transaction: null })).toMatchObject(
      refused("signature_content_fixed"),
    )
  }

  expect(change({ ...sent, transaction }, completed)).toMatchObject({ version: { transaction } })
  expect(
    change(
      { ...completed, transaction },
      { ...filed, transaction: { ...transaction, amount_minor: 110 } },
    ),
  ).toMatchObject(refused("signature_content_fixed"))
})

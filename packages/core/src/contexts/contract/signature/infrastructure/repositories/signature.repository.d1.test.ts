import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { SignatureEntity } from "@open-base/core/contract/signature/domain/entities/signature.entity"
import { SignatureChangeValue } from "@open-base/core/contract/signature/domain/values/signature-change.value"
import { SignatureRepository } from "@open-base/core/contract/signature/infrastructure/repositories/signature.repository"
import { IsContactReferencedBySignatures } from "@open-base/core/contract/signature/interface/queries/is-contact-referenced-by-signatures"
import { IsOpportunityReferencedBySignatures } from "@open-base/core/contract/signature/interface/queries/is-opportunity-referenced-by-signatures"
import { IsSignatureCompleted } from "@open-base/core/contract/signature/interface/queries/is-signature-completed"
import {
  cancelledAfter,
  completedAfter,
  sentAfter,
  signatureOf,
} from "@open-base/core/contract/signature/test/signature.test-support"

type Fields = ReturnType<typeof signatureOf>

const page = { history: false, offset: 0, limit: 50 }

/** 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: db.batch.bind(db),
    }),
    {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-10T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )
  const signatures = new SignatureRepository(context)

  const attempt = (fields: Fields) =>
    signatures.save(
      new SignatureEntity({ version: new SignatureChangeValue(fields), addedDocuments: [] }),
      crypto.randomUUID(),
    )

  /** 状態の移り変わりを確かめずに、版を順に保存する。 */
  const save = async (...versions: Fields[]) => {
    for (const fields of versions) {
      expect(await attempt(fields)).toEqual({
        id: fields.id,
        revision: fields.expected_revision + 1,
      })
    }
  }

  return { db, issued, context, signatures, attempt, save }
}

const subjectOf = (type: NonNullable<Fields["subject"]>["type"], id: string) => ({
  subject: { type, id, revision: 1 },
})

test("状態、指す先、外の書類の ID で絞り、題と宛先の名前で探す", async () => {
  const { signatures, save } = await setup()
  const id = crypto.randomUUID()
  const waiting = signatureOf({ name: "Master agreement", ...subjectOf("contract", id) })
  const finished = signatureOf({
    signers: [{ name: "Sam Example", contact: null, signed_on: null }],
  })
  const sent = sentAfter(finished)
  await save(waiting, sentAfter(waiting), finished, sent, completedAfter(sent))
  const idsOf = async (query: Partial<Parameters<typeof signatures.list>[0]>) =>
    (await signatures.list({ ...page, ...query })).map((signature) => signature.id)
  expect(await idsOf({ status: "sent" })).toEqual([waiting.id])
  expect(await idsOf({ status: "completed" })).toEqual([finished.id])
  expect(await idsOf({ status: "prepared" })).toEqual([])
  expect(await idsOf({ subject_id: id })).toEqual([waiting.id])
  expect(await idsOf({ external_document_id: sent.external_document?.id ?? "" })).toEqual([
    finished.id,
  ])
  expect(
    await idsOf({ external_document_id: sent.external_document?.id ?? "", status: "sent" }),
  ).toEqual([])
  expect(await idsOf({ search: "MASTER" })).toEqual([waiting.id])
  expect(await idsOf({ search: "sam ex" })).toEqual([finished.id])
  expect(await idsOf({ search: "Signing service" })).toEqual([])
  expect(await signatures.list({ ...page, id: finished.id, history: true })).toMatchObject([
    { revision: 3, status: "completed", completed_on: "2027-04-03" },
    { revision: 2, status: "sent", completed_on: null },
    { revision: 1, status: "prepared", external_document: null },
  ])
})

test("期限で絞ると、署名を待つ記録だけが、期限の順に並ぶ", async () => {
  const { signatures, save } = await setup()
  const on = (expires_on: string | null) => signatureOf({ expires_on })
  const [late, early, boundary, after, undated] = [
    on("2027-04-20"),
    on("2027-04-05"),
    on("2027-04-30"),
    on("2027-05-01"),
    on(null),
  ]
  const [finished, stopped, extended] = [on("2027-04-10"), on("2027-04-10"), on("2027-04-10")]
  await save(late, sentAfter(late), early, boundary, after, undated)
  await save(finished, sentAfter(finished), completedAfter(sentAfter(finished)))
  await save(stopped, cancelledAfter(stopped))
  await save(extended, { ...extended, expected_revision: 1, expires_on: "2027-06-30" })
  const idsOf = async (query: Partial<Parameters<typeof signatures.list>[0]>) =>
    (await signatures.list({ ...page, ...query })).map((signature) => signature.id)
  expect(await idsOf({ expires_by: "2027-04-30" })).toEqual([early.id, late.id, boundary.id])
  expect(await idsOf({ expires_by: "2027-04-30", status: "sent" })).toEqual([late.id])
  expect(await idsOf({ expires_by: "2027-04-30", status: "completed" })).toEqual([])
  expect(await idsOf({ expires_by: "2027-04-30", offset: 1, limit: 1 })).toEqual([late.id])
  expect(await signatures.list({ ...page, id: undated.id })).toMatchObject([{ expires_on: null }])
})

test("外の書類は一つの記録だけが持ち、取り消した後も、ほかの記録に渡さない", async () => {
  const { db, signatures, attempt, save } = await setup()
  const first = signatureOf()
  const sent = sentAfter(first)
  await save(first, sent)
  const other = { ...sent, id: crypto.randomUUID() }
  const isTaken = (fields: Fields) =>
    signatures.isExternalDocumentTaken(new SignatureChangeValue(fields))
  expect(await isTaken(completedAfter(sent))).toBe(false)
  expect(await isTaken(other)).toBe(true)
  expect(await isTaken(signatureOf())).toBe(false)
  await save(cancelledAfter(sent))
  // 製品の名前の書き方が違っても、同じ書類とみなす。
  const renamed = {
    ...other,
    external_document: { service: "SIGNING SERVICE", id: sent.external_document?.id ?? "" },
  }
  expect(await isTaken(renamed)).toBe(true)

  // 保存の前の確かめを同時に通っても、後の方は入らない。
  await save({ ...signatureOf({ id: other.id }) })
  expect(await attempt(renamed)).toMatchObject({ code: "catalog_write_conflict" })
  expect(
    await db
      .prepare("SELECT max(revision) AS revision FROM signature_revisions WHERE record_id=?")
      .bind(other.id)
      .first("revision"),
  ).toBe(1)
})

test("署名が済んだとするのは、その種類のその版を指す記録が、取り消したものを除いて全て締結まで進んだときだけ", async () => {
  const { context, save } = await setup()
  const id = crypto.randomUUID()
  const isCompleted = (extra: Partial<{ type: "quotation"; id: string; revision: number }> = {}) =>
    new IsSignatureCompleted(context).execute({ type: "contract", id, revision: 1, ...extra })
  const prepared = signatureOf(subjectOf("contract", id))
  const sent = sentAfter(prepared)
  expect(await isCompleted()).toBe(false)
  await save(prepared, sent)
  expect(await isCompleted()).toBe(false)
  const completed = completedAfter(sent)
  await save(completed, { ...completed, expected_revision: 3 })
  expect(await isCompleted()).toBe(true)
  // 署名の後に中身を変えた版と、種類の違う記録には、答えを広げない。
  expect(await isCompleted({ revision: 2 })).toBe(false)
  expect(await isCompleted({ type: "quotation" })).toBe(false)
  expect(await isCompleted({ id: crypto.randomUUID() })).toBe(false)

  // 同じ版の覚書がまだ済んでいなければ、先に済んだ方で済んだことにしない。
  const memorandum = signatureOf(subjectOf("contract", id))
  await save(memorandum)
  expect(await isCompleted()).toBe(false)
  await save(sentAfter(memorandum))
  expect(await isCompleted()).toBe(false)
  await save(cancelledAfter(sentAfter(memorandum)))
  expect(await isCompleted()).toBe(true)

  // 指す先を替えた準備は、前に指していた方を待たせない。取り消しだけでは済んだことにならない。
  const moved = signatureOf(subjectOf("contract", id))
  const other = crypto.randomUUID()
  await save(moved, { ...moved, ...subjectOf("quotation", other), expected_revision: 1 })
  expect(await isCompleted()).toBe(true)
  await save(cancelledAfter({ ...moved, ...subjectOf("quotation", other), expected_revision: 1 }))
  expect(await isCompleted({ type: "quotation", id: other })).toBe(false)
})

test("商談と連絡先は、差し替える前の版が指していただけでも、指していると答える", async () => {
  const { context, save } = await setup()
  const id = crypto.randomUUID()
  const contact = { id: crypto.randomUUID(), revision: 1 }
  const isOpportunityReferenced = (opportunityId: string) =>
    new IsOpportunityReferencedBySignatures(context).execute({ opportunityId })
  const isContactReferenced = (contactId: string) =>
    new IsContactReferencedBySignatures(context).execute({ contactId })
  await save(signatureOf(subjectOf("quotation", id)))
  expect(await isOpportunityReferenced(id)).toBe(false)
  expect(await isContactReferenced(contact.id)).toBe(false)
  const prepared = signatureOf({
    ...subjectOf("opportunity", id),
    signers: [
      { name: "Alex Example", contact: null, signed_on: null },
      { name: "Kim Example", contact, signed_on: null },
    ],
  })
  await save(prepared, signatureOf({ id: prepared.id, expected_revision: 1 }))
  expect(await isOpportunityReferenced(id)).toBe(true)
  expect(await isContactReferenced(contact.id)).toBe(true)
  expect(await isContactReferenced(crypto.randomUUID())).toBe(false)
})

test("外の書類の ID、指す先、期限、取引の日・金額・取引先は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, signatures } = await setup()
  const id = crypto.randomUUID()
  const plansOf = async (run: () => Promise<unknown>) => {
    issued.length = 0
    await run()
    expect(issued).toHaveLength(1)
    const query = issued[0]!
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => id))
      .all<{ detail: string }>()
    return plan.results.map((row) => row.detail).join("\n")
  }
  for (const [index, run] of [
    [
      "signature_external_document",
      () => signatures.list({ ...page, external_document_id: "doc-1" }),
    ],
    [
      "signature_external_document",
      () => signatures.isExternalDocumentTaken(new SignatureChangeValue(sentAfter(signatureOf()))),
    ],
    ["signature_subject", () => signatures.list({ ...page, subject_id: id, status: "sent" })],
    [
      "signature_transaction_date",
      () =>
        signatures.list({ ...page, transaction_from: "2027-04-01", transaction_to: "2027-04-30" }),
    ],
    [
      "signature_transaction_amount",
      () => signatures.list({ ...page, currency: "JPY", min_amount_minor: 10 }),
    ],
    [
      "signature_transaction_party",
      () => signatures.list({ ...page, counterparty_name: "Example" }),
    ],
    ["signature_expiry", () => signatures.list({ ...page, expires_by: "2027-04-30" })],
    [
      "signature_subject",
      () => new IsSignatureCompleted(context).execute({ type: "contract", id, revision: 1 }),
    ],
    [
      "signature_subject",
      () => new IsOpportunityReferencedBySignatures(context).execute({ opportunityId: id }),
    ],
  ] as const) {
    const plan = await plansOf(run)
    expect(plan).toContain(`USING INDEX ${index}`)
    expect(plan).not.toMatch(/SCAN (current|signature_revisions)/)
  }
})

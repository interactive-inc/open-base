import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { InquiryErasureEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-erasure.entity"
import { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { IsExternalReferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/is-external-referenced-by-inquiries"
import { IsReferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/is-referenced-by-inquiries"
import {
  inquiryOf,
  leadId,
  opportunityId,
  requesterOf,
  savedInquiryOf,
  today,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

const page = { history: false, offset: 0, limit: 50 }
type Query = Parameters<InquiryRepository["list"]>[0]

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
      now: new Date("2027-04-10T01:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )

  const inquiries = new InquiryRepository(context)

  const save = async (extra: Parameters<typeof inquiryOf>[0]) => {
    const inquiry = inquiryOf(extra)
    expect(await inquiries.save(savedInquiryOf(inquiry), crypto.randomUUID())).toEqual({
      id: inquiry.id,
      revision: inquiry.expected_revision + 1,
    })
    return inquiry
  }

  const idsOf = async (query: Partial<Query>) =>
    (await inquiries.list({ ...page, ...query }, true)).map((inquiry) => inquiry.id)

  return { db, issued, context, inquiries, save, idsOf }
}

test("受け付けた日時を時差をそろえて比べ、終了していない状態は古い順、ほかは新しい順に返す", async () => {
  const { save, idsOf } = await setup()
  const middle = await save({ received_at: "2027-04-09T23:30:00Z" })
  const oldest = await save({ received_at: "2027-04-10T08:00:00+09:00" })
  const newest = await save({ received_at: "2027-04-10T00:00:00.000Z" })
  const same = await save({ received_at: "2027-04-10T09:00:00.000+09:00" })
  const latest = [newest.id, same.id].toSorted()

  expect(await idsOf({})).toEqual([...latest, middle.id, oldest.id])
  expect(await idsOf({ status: "new" })).toEqual([oldest.id, middle.id, ...latest])
  expect(await idsOf({ status: "new", offset: 1, limit: 1 })).toEqual([middle.id])

  await save({ ...oldest, expected_revision: 1, status: "closed" })
  await save({ ...newest, expected_revision: 1, status: "closed" })
  expect(await idsOf({ status: "closed" })).toEqual([newest.id, oldest.id])
  expect(await idsOf({ status: "new" })).toEqual([middle.id, same.id])
})

test("検索語は件名と、台帳にいない相手の名前、会社名、メールアドレス、電話の一部に一致する", async () => {
  const { save, idsOf } = await setup()
  const none = { name: null, organization_name: null, email: null, phone: null }
  const subject = await save({
    subject: "Price list",
    requester: requesterOf({ ...none, name: "Alex Example" }),
  })
  const name = await save({ requester: requesterOf({ ...none, name: "Sam Price" }) })
  const organization = await save({
    requester: requesterOf({ ...none, organization_name: "Price Trading" }),
  })
  const email = await save({ requester: requesterOf({ ...none, email: "price@example.com" }) })
  const phone = await save({ requester: requesterOf({ ...none, phone: "+81 (90) 0000-1234" }) })

  expect((await idsOf({ search: "PRICE" })).toSorted()).toEqual(
    [subject.id, name.id, organization.id, email.id].toSorted(),
  )
  for (const search of ["90-0000-1234", "00001234", "９０ー００００"]) {
    expect(await idsOf({ search })).toEqual([phone.id])
  }
  // 記号だけの検索語は、どの電話にも一致させない。
  expect(await idsOf({ search: "-" })).toEqual([])
  expect(await idsOf({ search: "Unknown" })).toEqual([])
})

test("リードと商談を、最新の版が指す間だけ参照とみなし、外した問い合わせと消去した問い合わせは数えない", async () => {
  const { context, save, idsOf } = await setup()
  const query = new IsReferencedByInquiries(context)
  const isReferenced = () =>
    Promise.all([
      query.execute({ type: "lead", id: leadId }),
      query.execute({ type: "opportunity", id: opportunityId }),
    ])

  await save({ lead_id: opportunityId, opportunity_id: leadId })
  expect(await isReferenced()).toEqual([false, false])

  const inquiry = await save({ lead_id: leadId })
  expect(await isReferenced()).toEqual([true, false])
  expect(await idsOf({ lead_id: leadId })).toEqual([inquiry.id])

  await save({ ...inquiry, expected_revision: 1, lead_id: null, opportunity_id: opportunityId })
  expect(await isReferenced()).toEqual([false, true])
  expect(await idsOf({ lead_id: leadId })).toEqual([])
  expect(await idsOf({ opportunity_id: opportunityId })).toEqual([inquiry.id])

  const erasure = InquiryErasureEntity.plan(
    { inquiry_id: inquiry.id, basis: "individual_number" },
    { revision: 2, status: "new", recordedOn: today },
    today,
    null,
  )
  if (erasure instanceof Error) {
    throw erasure
  }
  expect(
    await new InquiryErasureRepository(context).save(erasure, crypto.randomUUID()),
  ).toMatchObject({ inquiry_id: inquiry.id })
  expect(await isReferenced()).toEqual([false, false])
})

test("相手、担当者、リード、商談は索引で引き、一覧は受け付けた日時の索引の順に読む", async () => {
  const { db, issued, context, inquiries, save } = await setup()

  // 値の無い版まで載せた索引は、相手も担当者も指さない問い合わせばかりだと、統計を取った後に使われなくなる。
  await Promise.all(Array.from({ length: 30 }, () => save({})))
  await db.exec("ANALYZE")
  issued.length = 0

  const id = crypto.randomUUID()
  const received = "SCAN current USING INDEX inquiry_received"
  const listed: ReadonlyArray<readonly [Partial<Query>, string]> = [
    [{}, received],
    [{ status: "new" }, received],
    [{ search: "example" }, received],
    [{ person_id: id }, "SEARCH current USING INDEX inquiry_requester_person (<expr>=?)"],
    [
      { organization_id: id },
      "SEARCH current USING INDEX inquiry_requester_organization (<expr>=?)",
    ],
    [
      { counterparty_id: id },
      "SEARCH current USING INDEX inquiry_requester_counterparty (<expr>=?)",
    ],
    [{ assignee_id: id }, "SEARCH current USING INDEX inquiry_assignee (<expr>=?)"],
    [{ lead_id: id }, "SEARCH current USING INDEX inquiry_lead (<expr>=?)"],
    [{ opportunity_id: id }, "SEARCH current USING INDEX inquiry_opportunity (<expr>=?)"],
  ]
  const referenced = (["person", "organization", "counterparty"] as const).map(
    (type) =>
      [type, `SEARCH inquiry_revisions USING INDEX inquiry_requester_${type} (<expr>=?)`] as const,
  )
  const pointed = (["lead", "opportunity"] as const).map(
    (type) => [type, `SEARCH current USING INDEX inquiry_${type} (<expr>=?)`] as const,
  )

  for (const [query] of listed) {
    await inquiries.list({ ...page, ...query }, true)
  }
  const isReferenced = new IsExternalReferencedByInquiries(context)
  for (const [type] of referenced) {
    expect(await isReferenced.execute({ type, id })).toBe(false)
  }

  const isPointed = new IsReferencedByInquiries(context)
  for (const [type] of pointed) {
    expect(await isPointed.execute({ type, id })).toBe(false)
  }

  const expected = [...listed, ...referenced, ...pointed].map(([, step]) => step)
  expect(issued).toHaveLength(expected.length)

  for (const [position, query] of issued.entries()) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    const steps = plan.results.map((step) => step.detail)
    expect(steps).toContain(expected[position])
    if (expected[position] === received) {
      // 日時の同じ問い合わせだけを並べ直し、全ての問い合わせは並べ直さない。
      expect(steps).not.toContain("USE TEMP B-TREE FOR ORDER BY")
    }
  }
})

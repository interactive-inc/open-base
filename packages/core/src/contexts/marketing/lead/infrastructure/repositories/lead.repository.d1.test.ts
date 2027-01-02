import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { ReadLeadRefusals } from "@open-base/core/marketing/lead/interface/queries/read-lead-refusals"
import { IsPartyReferencedByLeads } from "@open-base/core/marketing/lead/interface/queries/is-party-referenced-by-leads"
import { ReadLastConvertedRevision } from "@open-base/core/marketing/lead/interface/queries/read-last-converted-revision"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

const page = { history: false, offset: 0, limit: 50 }
type Query = Parameters<LeadRepository["list"]>[0]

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
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )

  const leads = new LeadRepository(context)

  const save = async (extra: Parameters<typeof leadOf>[0]) => {
    const lead = leadOf(extra)
    const version = new LeadChangeValue(lead)
    expect(await leads.save(new LeadEntity({ version }), crypto.randomUUID())).toEqual({
      id: lead.id,
      revision: version.revision,
    })
    return lead
  }

  const idsOf = async (query: Partial<Query>) =>
    (await leads.list({ ...page, ...query })).map((lead) => lead.id)

  return { db, issued, context, leads, save, idsOf }
}

test("名前の一部、番号とメールアドレスの全体、幅で絞り、最新の版の値だけに一致する", async () => {
  const { save, idsOf } = await setup()
  const company = await save({
    company_name: "Example Trading",
    company_name_kana: "エグザンプルトレーディング",
    phone: "(03) 0000-1111",
    fax: "(03) 0000-2222",
    employee_count: 50,
    acquired_on: "2027-04-01",
  })
  const person = await save({
    company_name: null,
    person_name: "Alex Example",
    mobile_phone: "03.0000.1111",
    email: "First-Last@example.com",
    employee_count: 500,
    acquired_on: "2027-05-01",
  })
  const both = [company.id, person.id].toSorted()

  expect(await idsOf({ search: "EXAMPLE" })).toEqual(both)
  expect(await idsOf({ search: "trading" })).toEqual([company.id])
  expect(await idsOf({ search: "トレーディング" })).toEqual([company.id])
  expect(await idsOf({ fax: "０３ー００００ー２２２２" })).toEqual([company.id])
  expect(await idsOf({ phone: "0300002222" })).toEqual([])
  for (const phone of ["0300001111", "03-0000-1111", "０３ー００００ー１１１１"]) {
    expect(await idsOf({ phone })).toEqual(both)
  }
  expect(await idsOf({ phone: "0000-1111" })).toEqual([])
  expect(await idsOf({ email: "first-last@EXAMPLE.com" })).toEqual([person.id])
  expect(await idsOf({ min_employee_count: 50, max_employee_count: 100 })).toEqual([company.id])
  expect(await idsOf({ acquired_from: "2027-04-02", acquired_until: "2027-05-01" })).toEqual([
    person.id,
  ])

  await save({ ...company, expected_revision: 1, company_name: "Renamed", phone: null })
  expect(await idsOf({ search: "trading" })).toEqual([])
  expect(await idsOf({ phone: "0300001111" })).toEqual([person.id])
  expect(await idsOf({ id: company.id, search: "trading", history: true })).toEqual([company.id])
})

test("名前と読みの検索は版の本文を読まない索引で、FAXの番号はその索引で選ぶ", async () => {
  const { db, issued, leads, idsOf } = await setup()
  await idsOf({ search: "example" })
  await idsOf({ fax: "03-0000-0001" })
  await leads.latestFaxRefusal("03-0000-0001")
  const plans = []
  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    plans.push(plan.results.map((step) => step.detail).join("\n"))
  }
  expect(plans).toEqual([
    expect.stringMatching(/ matched USING (COVERING )?INDEX lead_search/),
    expect.stringContaining("SEARCH current USING INDEX lead_fax (<expr>=?)"),
    expect.stringContaining("SEARCH current USING INDEX lead_fax (<expr>=?)"),
  ])
})

test("担当、状態、地域、業種、経路で絞り、最後の識別子から続きを読む", async () => {
  const { save, idsOf } = await setup()
  const address = { postal_code: null, region: "Tokyo", city: null, lines: [] }
  const free = await save({ address, industry: "Retail", source: "Web" })
  const taken = await save({ address, owner_employee_id: "employee-1", status: "working" })

  expect(await idsOf({ owner_employee_id: null })).toEqual([free.id])
  expect(await idsOf({ owner_employee_id: "employee-1", status: "working" })).toEqual([taken.id])
  expect(await idsOf({ owner_employee_id: "employee-1", status: "new" })).toEqual([])
  expect(await idsOf({ region: "Tokyo", industry: "Retail", source: "Web" })).toEqual([free.id])

  const all = [free.id, taken.id].toSorted()
  expect(await idsOf({ region: "Tokyo", limit: 1 })).toEqual([all[0]])
  expect(await idsOf({ region: "Tokyo", after: all[0] })).toEqual([all[1]])
  expect(await idsOf({ after: all[1] })).toEqual([])
  expect(await idsOf({ ids: [taken.id, crypto.randomUUID()] })).toEqual([taken.id])
  expect(await idsOf({ ids: all, status: "new" })).toEqual([free.id])
  expect(await idsOf({ ids: [] })).toEqual([])
})

test("取引を始めた状態と、確かめた組織と人物で絞り、最新の版が指す相手だけを消せなくする", async () => {
  const { context, save, idsOf } = await setup()
  const organization_id = crypto.randomUUID()
  const person_id = crypto.randomUUID()
  const known = await save({ organization_id, person_id })
  const converted = { ...known, expected_revision: 1, converted_on: "2027-04-01" }
  await save({ ...converted, status: "converted" })
  await save({ status: "new" })

  expect(await idsOf({ person_id })).toEqual([known.id])
  expect(await idsOf({ organization_id, status: "converted" })).toEqual([known.id])
  expect(await idsOf({ person_id, status: "new" })).toEqual([])

  const isReferenced = (type: "organization" | "person", id: string) =>
    new IsPartyReferencedByLeads(context).execute({ type, id })
  expect(await isReferenced("organization", organization_id)).toBe(true)
  expect(await isReferenced("person", person_id)).toBe(true)
  expect(await isReferenced("person", organization_id)).toBe(false)

  // 外せば、前の版が指していても消せる。
  await save({ ...known, expected_revision: 2, organization_id: null, person_id: null })
  expect(await idsOf({ person_id })).toEqual([])
  expect(await isReferenced("organization", organization_id)).toBe(false)
  expect(await isReferenced("person", person_id)).toBe(false)
})

test("取引を始めていた最後の版は、始めていない間の訂正では変わらず、始めてから戻すと進む", async () => {
  const { context, save } = await setup()
  const lead = await save({})
  const last = (revision: number) =>
    new ReadLastConvertedRevision(context).execute({ id: lead.id, revision })

  await save({ ...lead, expected_revision: 1, note: "Corrected" })
  expect(await last(2)).toBe(0)
  await save({ ...lead, expected_revision: 2, status: "converted" })
  await save({ ...lead, expected_revision: 3, status: "converted", note: "Corrected" })
  await save({ ...lead, expected_revision: 4, status: "working" })
  expect(await last(5)).toBe(4)
  await save({ ...lead, expected_revision: 5, status: "nurturing" })
  expect(await last(6)).toBe(4)
  // 前の取引開始の再送は、その時より後の版を見ない。
  expect(await last(2)).toBe(0)
})

test("一覧と同じ条件に当たる全てのリードの、対象外と、最新の版の電話、FAX、メールの印だけを返す", async () => {
  const { context, save } = await setup()
  const refusals = async (filter: Omit<Parameters<ReadLeadRefusals["execute"]>[0], "on">) =>
    new Map(
      (await new ReadLeadRefusals(context).execute({ ...filter, on: "2027-04-02" })).map((lead) => [
        lead.id,
        [lead.is_excluded, lead.refuses_calls, lead.refuses_fax, lead.cannot_receive_email],
      ]),
    )
  const event = (on: string) => ({ on, evidence: { kind: "form" as const, reference: null } })
  const call_refusal = { on: "2027-04-01", note: "No sales calls" }
  const open = await save({ source: "Web" })
  const excluded = await save({ status: "excluded", excluded_reason: "closed", call_refusal })
  const refusing = await save({
    marketing_email: { consent: event("2027-04-01"), refusal: event("2027-04-01") },
  })
  const agreed = await save({ marketing_email: { consent: null, refusal: event("2027-04-01") } })
  await save({
    ...agreed,
    expected_revision: 1,
    marketing_email: { consent: event("2027-04-02"), refusal: event("2027-04-01") },
  })
  const converted = await save({ status: "converted" })
  const faxed = await save({ fax_refusal: call_refusal })
  const bounced = await save({
    email: "you@example.com",
    email_undeliverable_on: "2027-04-01",
    marketing_email: { consent: event("2027-04-02"), refusal: null },
  })

  expect(await refusals({})).toEqual(
    new Map([
      [open.id, [false, false, false, false]],
      [excluded.id, [true, true, false, false]],
      [refusing.id, [false, false, false, true]],
      [agreed.id, [false, false, false, false]],
      // 取引を始めた相手には、まだ取引の無い相手への声掛けをしない。
      [converted.id, [true, false, false, false]],
      [faxed.id, [false, false, true, false]],
      [bounced.id, [false, false, false, true]],
    ]),
  )
  expect([...(await refusals({ source: "Web" })).keys()]).toEqual([open.id])
  expect([...(await refusals({ ids: [excluded.id] })).keys()]).toEqual([excluded.id])
})

test("断った相手を同じ番号かアドレスで入れ直したリードも、断られたとみなす", async () => {
  const { db, issued, leads, save } = await setup()
  const event = (on: string) => ({ on, evidence: { kind: "form" as const, reference: null } })
  const marketing_email = { consent: event("2027-04-01"), refusal: event("2027-04-01") }
  const call_refusal = { on: "2027-04-01", note: null }
  await save({ phone: "03-1111-1111", email: "a@example.com", call_refusal, marketing_email })
  await save({
    mobile_phone: "090-2222-2222",
    email: "b@example.com",
    marketing_email,
    call_refusal,
  })
  await save({ phone: "-", call_refusal })
  await save({
    fax: "03-4444-4444",
    fax_refusal: call_refusal,
    email: "c@example.com",
    email_undeliverable_on: "2027-04-01",
  })
  await save({ fax: "-", fax_refusal: call_refusal })

  const none = [false, false, false] as const
  const expected = new Map<
    string,
    readonly [refuses_calls: boolean, refuses_fax: boolean, cannot_receive_email: boolean]
  >()
  for (const [extra, refuses] of [
    [{ phone: "(03)11111111", email: "A@Example.com" }, [true, false, true]],
    [{ mobile_phone: "03.1111.1111" }, [true, false, false]],
    [{ phone: "09022222222", mobile_phone: "03 1111 1111" }, [true, false, false]],
    [{ fax: "(03)44444444", email: "C@example.com" }, [false, true, true]],
    // 電話とFAXは、同じ番号でも別の手段として数える。
    [{ fax: "03-1111-1111", phone: "03-4444-4444" }, none],
    // 断られていない番号がほかにあるか、断られた後に改めて同意を受けていれば、声を掛けられる。
    [{ phone: "03-1111-1111", mobile_phone: "090-3333-3333" }, none],
    [
      {
        email: "b@example.com",
        marketing_email: { consent: event("2027-04-02"), refusal: null },
      },
      none,
    ],
    // 番号の欄が記号だけのリードどうしは、同じ番号とみなさない。
    [{ phone: "-", fax: "-" }, none],
    [{}, none],
  ] as const) {
    expected.set((await save(extra)).id, refuses)
  }

  issued.length = 0
  const read = await leads.refusals({ ids: [...expected.keys()] }, "2027-04-02")
  expect(
    new Map(
      read.map((one) => [one.id, [one.refuses_calls, one.refuses_fax, one.cannot_receive_email]]),
    ),
  ).toEqual(expected)

  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${issued[0]}`)
    .bind("2027-04-02", "[]", "2027-04-02")
    .all<{ detail: string }>()
  const steps = plan.results.map((step) => step.detail)
  for (const index of ["lead_phone", "lead_mobile_phone", "lead_fax", "lead_email"]) {
    expect(steps).toContain(`SEARCH current USING INDEX ${index} (<expr>=?)`)
  }
})

test("同じ番号かアドレスを持つどれかのリードの最新の版が、最後に断った記録を返す", async () => {
  const { leads, save } = await setup()
  const event = (on: string) => ({ on, evidence: { kind: "form" as const, reference: null } })
  const refusedOn = (on: string) => ({ marketing_email: { consent: null, refusal: event(on) } })

  await save({ phone: "03-1111-1111", call_refusal: { on: "2027-04-02", note: "Last" } })
  await save({
    mobile_phone: "０３（1111）1111",
    call_refusal: { on: "2027-04-01", note: "First" },
  })
  await save({ phone: "03-1111-1111" })
  expect(await leads.latestCallRefusal("03 1111 1111")).toEqual({ on: "2027-04-02", note: "Last" })

  const renumbered = await save({
    phone: "03-2222-2222",
    call_refusal: { on: "2027-04-01", note: null },
  })
  await save({ ...renumbered, expected_revision: 1, phone: "03-3333-3333" })
  expect(await leads.latestCallRefusal("03-2222-2222")).toBeNull()

  await save({ fax: "03-4444-4444", fax_refusal: { on: "2027-04-01", note: null } })
  await save({ phone: "03-4444-4444" })
  expect(await leads.latestFaxRefusal("0344444444")).toEqual({ on: "2027-04-01", note: null })
  expect(await leads.latestFaxRefusal("03-1111-1111")).toBeNull()

  await save({ email: "c@example.com", email_undeliverable_on: "2027-04-01" })
  await save({ email: "C@example.com", email_undeliverable_on: "2027-04-02" })
  await save({ email: "c@example.com" })
  expect(await leads.latestUndeliverableOn("c@example.com")).toBe("2027-04-02")
  expect(await leads.latestUndeliverableOn("a@example.com")).toBeNull()

  await save({ email: "a@example.com", ...refusedOn("2027-04-01") })
  await save({ email: "A@Example.com", ...refusedOn("2027-04-02") })
  expect(await leads.latestEmailRefusal("a@example.com", "2027-04-03")).toEqual(event("2027-04-02"))
  expect(await leads.latestEmailRefusal("b@example.com", "2027-04-03")).toBeNull()

  // 同じ日の同意では拒否が残り、後の日の同意は、別のリードが受けたものでも拒否を終わらせる。
  for (const [on, refusal] of [
    ["2027-04-02", event("2027-04-02")],
    ["2027-04-03", null],
  ] as const) {
    await save({
      email: "a@example.com",
      marketing_email: { consent: event(on), refusal: null },
    })
    expect(await leads.latestEmailRefusal("a@example.com", "2027-04-02")).toEqual(
      event("2027-04-02"),
    )
    expect(await leads.latestEmailRefusal("a@example.com", "2027-04-03")).toEqual(refusal)
  }
})

test("どの絞り方も索引で引き、続きを読む一覧は並べ直さない", async () => {
  const { db, issued, context, leads } = await setup()
  const id = crypto.randomUUID()

  const searched = "SEARCH matched USING INDEX lead_search (record_id=? AND revision=?)"
  /** 当たりが多い絞り方。識別子の順に読み、読む行を頁の大きさで止める。 */
  const ordered: ReadonlyArray<readonly [Partial<Query>, string]> = [
    [{ after: id }, "SEARCH lead_heads USING INDEX sqlite_autoindex_lead_heads_1 (record_id>?)"],
    [
      { owner_employee_id: "employee-1", after: id },
      "SEARCH current USING INDEX lead_owner (<expr>=? AND record_id>?)",
    ],
    ...[
      { owner_employee_id: null },
      { status: "new" as const },
      { source: "Web" },
      { region: "Tokyo", industry: "Retail" },
      { search: "example" },
      { min_employee_count: 100, max_employee_count: 300 },
      { acquired_from: "2027-04-01", acquired_until: "2027-04-30" },
    ].map((query) => [query, searched] as const),
  ]
  /** 当たりが少ない完全一致。当たりの多い条件を重ねても、完全一致の索引から引く。 */
  const exact = (
    [
      [{ owner_employee_id: "employee-1" }, "lead_owner"],
      [{ organization_id: id }, "lead_organization"],
      [{ person_id: id }, "lead_person"],
      [{ duplicate_of_id: id }, "lead_duplicate_of"],
      [{ email: "you@example.com" }, "lead_email"],
      [{ phone: "0300000000" }, "lead_phone"],
      [{ phone: "0300000000" }, "lead_mobile_phone"],
      [{ fax: "0300000000" }, "lead_fax"],
    ] as ReadonlyArray<readonly [Partial<Query>, string]>
  ).map(
    ([query, index]) =>
      [
        { ...query, status: "new" as const, source: "Web", region: "Tokyo" },
        `SEARCH current USING INDEX ${index} (<expr>=?)`,
      ] as const,
  )

  for (const [query] of [...ordered, ...exact]) {
    await leads.list({ ...page, ...query })
  }
  await leads.refusals({ ids: [id] }, "2027-04-02")
  await leads.latestCallRefusal("0300000000")
  await leads.latestEmailRefusal("you@example.com", "2027-04-03")
  await leads.isSurvivor(id)
  await new IsPartyReferencedByLeads(context).execute({ type: "organization", id })
  await new IsPartyReferencedByLeads(context).execute({ type: "person", id })
  await new ReadLastConvertedRevision(context).execute({ id, revision: 1 })

  const expected = [
    ...ordered.map(([, step]) => step),
    ...exact.map(([, step]) => step),
    "SEARCH current USING INDEX sqlite_autoindex_lead_revisions_1 (record_id=? AND revision=?)",
    "SEARCH current USING INDEX lead_phone (<expr>=?)",
    "SEARCH current USING INDEX lead_email (<expr>=?)",
    "SEARCH lead_revisions USING INDEX lead_duplicate_of (<expr>=?)",
    "SEARCH lead_revisions USING INDEX lead_organization (<expr>=?)",
    "SEARCH lead_revisions USING INDEX lead_person (<expr>=?)",
    "SEARCH lead_revisions USING INDEX lead_search (record_id=? AND revision<?)",
  ]
  expect(issued).toHaveLength(expected.length)

  for (const [position, query] of issued.entries()) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    const steps = plan.results.map((step) => step.detail)
    expect(steps).toContain(expected[position])
    if (position < ordered.length) {
      expect(steps).not.toContain("USE TEMP B-TREE FOR ORDER BY")
    }
  }
})

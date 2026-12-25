import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { IsOrganizationReferencedByLeads } from "@open-base/core/marketing/lead/interface/queries/is-organization-referenced-by-leads"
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
    phone: "(03) 0000-1111",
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
})

test("どの絞り方も索引で引き、続きを読む一覧は並べ直さない", async () => {
  const { db, issued, context, leads } = await setup()
  const id = crypto.randomUUID()

  /** 当たりが多い絞り方。索引の並びのまま識別子の順に読み、読む行を頁の大きさで止める。 */
  const ordered: ReadonlyArray<readonly [Partial<Query>, string]> = [
    [{ after: id }, "SEARCH current USING INDEX lead_search (record_id>?)"],
    [
      { owner_employee_id: "employee-1", status: "new", after: id },
      "SEARCH current USING INDEX lead_owner (<expr>=? AND <expr>=? AND record_id>?)",
    ],
    [
      { owner_employee_id: null, status: "new" },
      "SEARCH current USING INDEX lead_owner (<expr>=? AND <expr>=?)",
    ],
    [{ status: "new" }, "SEARCH current USING INDEX lead_status (<expr>=?)"],
    [{ region: "Tokyo" }, "SEARCH current USING INDEX lead_region (<expr>=?)"],
    [{ industry: "Retail" }, "SEARCH current USING INDEX lead_industry (<expr>=?)"],
    [{ source: "Web" }, "SEARCH current USING INDEX lead_source (<expr>=?)"],
    ...[
      { search: "example" },
      { min_employee_count: 100, max_employee_count: 300 },
      { acquired_from: "2027-04-01", acquired_until: "2027-04-30" },
    ].map(
      (query) =>
        [query, "SEARCH matched USING INDEX lead_search (record_id=? AND revision=?)"] as const,
    ),
  ]
  /** 当たりが少ない完全一致。 */
  const exact: ReadonlyArray<readonly [Partial<Query>, string]> = [
    [{ organization_id: id }, "SEARCH current USING INDEX lead_organization (<expr>=?)"],
    [{ duplicate_of_id: id }, "SEARCH current USING INDEX lead_duplicate_of (<expr>=?)"],
    [{ email: "you@example.com" }, "SEARCH current USING INDEX lead_email (<expr>=?)"],
    [{ phone: "0300000000" }, "SEARCH current USING INDEX lead_phone (<expr>=?)"],
    [{ phone: "0300000000" }, "SEARCH current USING INDEX lead_mobile_phone (<expr>=?)"],
  ]

  for (const [query] of [...ordered, ...exact]) {
    await leads.list({ ...page, ...query })
  }
  await leads.isSurvivor(id)
  await new IsOrganizationReferencedByLeads(context).execute({ organizationId: id })

  const expected = [
    ...ordered.map(([, step]) => step),
    ...exact.map(([, step]) => step),
    "SEARCH lead_revisions USING INDEX lead_duplicate_of (<expr>=?)",
    "SEARCH lead_revisions USING INDEX lead_organization (<expr>=?)",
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

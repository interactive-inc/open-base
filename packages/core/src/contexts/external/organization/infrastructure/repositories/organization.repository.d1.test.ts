import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { organizationOf } from "@open-base/core/external/organization/test/organization.test-support"

const page = { history: false, offset: 0, limit: 50 }
type Query = Partial<Parameters<OrganizationRepository["list"]>[0]>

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

  const organizations = new OrganizationRepository(
    withRevisionAccess(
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
    ),
  )

  const save = async (extra: Parameters<typeof organizationOf>[0]) => {
    const organization = organizationOf({
      id: crypto.randomUUID(),
      aliases: [],
      corporate_number: null,
      ...extra,
    })
    const version = new OrganizationChangeValue(organization)
    expect(
      await organizations.save(new OrganizationEntity({ version }), crypto.randomUUID()),
    ).toEqual({ id: organization.id, revision: version.revision })
    return organization
  }

  const idsOf = async (query: Query) =>
    (await organizations.list({ ...page, ...query })).map((organization) => organization.id)

  return { db, issued, save, idsOf }
}

test("名称と読みと別名の一部と、法人番号の全体で探し、最新の版の値だけに一致する", async () => {
  const { save, idsOf } = await setup()
  const named = await save({
    name: "Example Trading",
    name_kana: "エグザンプルトレーディング",
    corporate_number: "9999999999990",
  })
  const aliased = await save({ name: "Sample Works", aliases: ["Old Name", "example works"] })
  const both = [named.id, aliased.id].toSorted()

  expect(await idsOf({ search: "EXAMPLE" })).toEqual(both)
  expect(await idsOf({ search: "trading" })).toEqual([named.id])
  expect(await idsOf({ search: "old name" })).toEqual([aliased.id])
  expect(await idsOf({ search: "OldName" })).toEqual([aliased.id])
  expect(await idsOf({ search: "Example　Trading" })).toEqual([named.id])
  expect(await idsOf({ search: "エグザンプル トレーディング" })).toEqual([named.id])
  expect(await idsOf({ search: "999999 9999990" })).toEqual([])
  expect(await idsOf({ search: "トレーディング" })).toEqual([named.id])
  expect(await idsOf({ search: "9999999999990" })).toEqual([named.id])
  expect(await idsOf({ search: "999999999" })).toEqual([])

  await save({ ...named, expected_revision: 1, name: "Renamed", corporate_number: null })
  expect(await idsOf({ search: "trading" })).toEqual([])
  expect(await idsOf({ search: "9999999999990" })).toEqual([])
  expect(await idsOf({ search: "renamed" })).toEqual([named.id])
  // 履歴では、版ごとに自分の値と比べる。
  expect(await idsOf({ id: named.id, search: "trading", history: true })).toEqual([named.id])
})

test("都道府県、業種、従業員数の幅で絞り、識別子の順に頁を分ける", async () => {
  const { save, idsOf } = await setup()
  const small = await save({ region: "Tokyo", industry: "Printing", employee_count: 30 })
  const large = await save({ region: "Tokyo", industry: "Retail", employee_count: 300 })
  const unknown = await save({ region: "Tokyo" })
  await save({ region: "Osaka", industry: "Printing", employee_count: 100 })
  const tokyo = [small.id, large.id, unknown.id].toSorted()

  expect(await idsOf({ region: "Tokyo" })).toEqual(tokyo)
  expect(await idsOf({ region: "Tok" })).toEqual([])
  expect(await idsOf({ region: "Tokyo", industry: "Printing" })).toEqual([small.id])
  expect(await idsOf({ region: "Tokyo", min_employee_count: 30, max_employee_count: 299 })).toEqual(
    [small.id],
  )
  expect(await idsOf({ region: "Tokyo", min_employee_count: 31 })).toEqual([large.id])
  expect(await idsOf({ region: "Tokyo", search: "example", limit: 2 })).toEqual(tokyo.slice(0, 2))
  expect(await idsOf({ region: "Tokyo", search: "example", limit: 2, offset: 2 })).toEqual(
    tokyo.slice(2),
  )

  await save({ ...small, expected_revision: 1, region: "Osaka" })
  expect(await idsOf({ region: "Tokyo", industry: "Printing" })).toEqual([])
})

test("売上高の幅と決算の月で絞り、分からない組織は出さない", async () => {
  const { save, idsOf } = await setup()
  const small = await save({ annual_revenue_yen: 10_000_000, fiscal_year_end_month: 3 })
  const large = await save({ annual_revenue_yen: 900_000_000, fiscal_year_end_month: 12 })
  await save({})

  expect(await idsOf({ min_annual_revenue_yen: 10_000_000 })).toEqual(
    [small.id, large.id].toSorted(),
  )
  expect(await idsOf({ max_annual_revenue_yen: 10_000_000 })).toEqual([small.id])
  expect(await idsOf({ fiscal_year_end_month: 12 })).toEqual([large.id])
})

test("検索と絞り込みは版の本文を読まない索引で選び、選んだ後に並べ直さない", async () => {
  const { db, issued, idsOf } = await setup()
  const queries: Query[] = [
    { search: "example" },
    { region: "Tokyo" },
    { industry: "Printing" },
    { min_employee_count: 100, max_employee_count: 300 },
    { min_annual_revenue_yen: 100, max_annual_revenue_yen: 300, fiscal_year_end_month: 3 },
    { search: "example", region: "Tokyo", industry: "Printing", min_employee_count: 100 },
  ]
  for (const query of queries) {
    await idsOf(query)
  }
  expect(issued).toHaveLength(queries.length)

  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ detail: string }>()
    const steps = plan.results.map((step) => step.detail)
    expect(steps).toEqual(
      expect.arrayContaining([
        "SCAN matched USING INDEX organization_search",
        "SEARCH organization_heads USING INDEX sqlite_autoindex_organization_heads_1 (record_id=?)",
        "SEARCH current USING INDEX sqlite_autoindex_organization_revisions_1 (record_id=? AND revision=?)",
      ]),
    )
    expect(steps).not.toContain("USE TEMP B-TREE FOR ORDER BY")
  }
})

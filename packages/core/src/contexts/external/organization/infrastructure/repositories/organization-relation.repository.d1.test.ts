import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { OrganizationRelationEntity } from "@open-base/core/external/organization/domain/entities/organization-relation.entity"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationRelationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-relation.repository"
import {
  organizationOf,
  relationOf,
} from "@open-base/core/external/organization/test/organization.test-support"

type Extra = Parameters<typeof relationOf>[0]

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
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )

  const relations = new OrganizationRelationRepository(context)

  const organization = async () => {
    const version = new OrganizationChangeValue(
      organizationOf({ id: crypto.randomUUID(), corporate_number: null }),
    )
    await new OrganizationRepository(context).save(
      new OrganizationEntity({ version }),
      crypto.randomUUID(),
    )
    return version.id
  }

  const valueOf = (extra: Extra) =>
    new OrganizationRelationChangeValue(relationOf({ id: crypto.randomUUID(), ...extra }))

  const save = async (extra: Extra) => {
    const relation = relationOf({ id: crypto.randomUUID(), ...extra })
    const version = new OrganizationRelationChangeValue(relation)
    expect(
      await relations.save(new OrganizationRelationEntity({ version }), crypto.randomUUID()),
    ).toEqual({ id: version.id, revision: version.revision })
    return relation
  }

  return { db, issued, relations, organization, valueOf, save }
}

test("組織はどちらの側にあっても当て、種類と、その日に続いている関係で絞る", async () => {
  const { relations, organization, save } = await setup()
  const [company, association, branch, other] = await Promise.all([
    organization(),
    organization(),
    organization(),
    organization(),
  ])
  const membership = await save({
    from_organization_id: company,
    to_organization_id: association,
    starts_on: "2027-04-01",
    ends_on: "2028-04-01",
  })
  const headquarters = await save({
    from_organization_id: company,
    to_organization_id: branch,
    kind: "parent_of",
  })
  await save({ from_organization_id: other, to_organization_id: association })

  const idsOf = async (query: Partial<Parameters<typeof relations.list>[0]>) =>
    (await relations.list({ ...page, ...query })).map((relation) => relation.id).toSorted()
  const both = [membership.id, headquarters.id].toSorted()

  expect(await idsOf({ organization_id: company })).toEqual(both)
  expect(await idsOf({ organization_id: branch })).toEqual([headquarters.id])
  expect(await idsOf({ organization_id: association })).toHaveLength(2)
  expect(await idsOf({ organization_id: company, kind: "member_of" })).toEqual([membership.id])

  // 終わりの日は期間に含まない。始まりの日が分からない関係は、どの日より前から続いているとみなす。
  for (const [on, expected] of [
    ["2027-03-31", [headquarters.id]],
    ["2027-04-01", both],
    ["2028-03-31", both],
    ["2028-04-01", [headquarters.id]],
  ] as const) {
    expect(await idsOf({ organization_id: company, on })).toEqual(expected)
  }

  // 日で絞るのは最新の版で、直した前の期間では当てない。
  await save({ ...membership, expected_revision: 1, ends_on: "2027-10-01" })
  expect(await idsOf({ organization_id: association, on: "2027-10-01" })).not.toContain(
    membership.id,
  )
  expect(await idsOf({ id: membership.id, history: true })).toHaveLength(2)
})

test("同じ組と種類の別の関係と期間が重なるかを、最新の版だけで見る", async () => {
  const { relations, organization, valueOf, save } = await setup()
  const pair = {
    from_organization_id: await organization(),
    to_organization_id: await organization(),
  }
  const first = await save({ ...pair, starts_on: "2027-04-01", ends_on: "2028-04-01" })
  const isOverlapping = (extra: Extra) => relations.isOverlapping(valueOf({ ...pair, ...extra }))

  expect(await isOverlapping({ starts_on: "2028-03-31", ends_on: null })).toBe(true)
  expect(await isOverlapping({ starts_on: "2028-04-01", ends_on: null })).toBe(false)
  expect(await isOverlapping({ starts_on: null, ends_on: "2027-04-02" })).toBe(true)
  expect(await isOverlapping({ starts_on: null, ends_on: "2027-04-01" })).toBe(false)
  expect(await isOverlapping({})).toBe(true)
  // 自分自身、向きの違う組、種類の違う関係とは比べない。親をたどって元に戻る関係も持てる。
  expect(await isOverlapping({ id: first.id })).toBe(false)
  expect(await isOverlapping({ kind: "parent_of" })).toBe(false)
  expect(
    await isOverlapping({
      from_organization_id: pair.to_organization_id,
      to_organization_id: pair.from_organization_id,
    }),
  ).toBe(false)

  await save({ ...first, expected_revision: 1, ends_on: "2027-10-01" })
  expect(await isOverlapping({ starts_on: "2027-10-01" })).toBe(false)
  expect(await isOverlapping({ starts_on: "2027-09-30" })).toBe(true)
})

test("保存と同時に、重なる関係と、記録の無い組織との関係を断る", async () => {
  const { relations, organization, valueOf, save } = await setup()
  const pair = {
    from_organization_id: await organization(),
    to_organization_id: await organization(),
  }
  const refused = async (extra: Extra) =>
    expect(
      await relations.save(
        new OrganizationRelationEntity({ version: valueOf({ ...pair, ...extra }) }),
        crypto.randomUUID(),
      ),
    ).toMatchObject({ code: "catalog_write_conflict" })

  await save({ ...pair, starts_on: "2027-04-01", ends_on: "2028-04-01" })
  await refused({})
  await refused({ starts_on: "2028-03-31" })
  await refused({ from_organization_id: crypto.randomUUID() })
  await refused({ to_organization_id: crypto.randomUUID() })
  await save({ ...pair, starts_on: "2028-04-01" })
  await save({ ...pair, kind: "parent_of" })
  expect(await relations.list({ ...page, organization_id: pair.to_organization_id })).toHaveLength(
    3,
  )
})

test("組織で絞る一覧と重なりの確かめは、全件を読まずに索引で引く", async () => {
  const { db, issued, relations, valueOf } = await setup()
  const relation = valueOf({})
  issued.length = 0
  await relations.list({
    ...page,
    organization_id: relation.to_organization_id,
    kind: "member_of",
    on: "2027-04-01",
  })
  await relations.isOverlapping(relation)
  expect(issued).toHaveLength(2)

  const [listed, compared] = await Promise.all(
    issued.map(async (query) => {
      const plan = await db
        .prepare(`EXPLAIN QUERY PLAN ${query}`)
        .bind(...Array.from({ length: query.split("?").length - 1 }, () => "x"))
        .all<{ detail: string }>()
      return plan.results.map((row) => row.detail).join("\n")
    }),
  )
  expect(listed).toContain("SEARCH current USING INDEX organization_relation_from (<expr>=?)")
  expect(listed).toContain("SEARCH current USING INDEX organization_relation_to (<expr>=?)")
  expect(listed).not.toContain("SCAN")
  expect(compared).toContain(
    "SEARCH current USING INDEX organization_relation_from (<expr>=? AND <expr>=?)",
  )
  expect(compared).not.toMatch(/SCAN (?!CONSTANT)/)
})

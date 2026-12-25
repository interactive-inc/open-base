import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { CampaignEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign.entity"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"

const page = { history: false, offset: 0, limit: 50 }
type Query = Parameters<CampaignRepository["list"]>[0]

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

  const campaigns = new CampaignRepository(context)

  const attempt = (fields: ReturnType<typeof campaignOf>) =>
    campaigns.save(
      new CampaignEntity({ version: new CampaignChangeValue(fields) }),
      crypto.randomUUID(),
    )

  const save = async (extra: Parameters<typeof campaignOf>[0]) => {
    const campaign = campaignOf(extra)
    expect(await attempt(campaign)).toMatchObject({ id: campaign.id })
    return campaign
  }

  const idsOf = async (query: Partial<Query>) =>
    (await campaigns.list({ ...page, ...query })).map((campaign) => campaign.id)

  return { db, issued, campaigns, attempt, save, idsOf }
}

test("状態、手段、担当、親、始まりの日、名前の一部で絞り、最新の版の値だけに一致する", async () => {
  const { save, idsOf } = await setup()
  const year = await save({ name: "Year plan", starts_on: "2027-04-01", ends_on: "2028-03-31" })
  const april = await save({
    name: "April calls",
    channel: "other",
    status: "active",
    starts_on: "2027-04-10",
    owner_employee_id: "employee-1",
    parent_id: year.id,
  })
  const undated = await save({ name: "Newsletter", channel: "email" })
  await save({ ...april, expected_revision: 1, channel: "call", name: "Spring calls" })

  expect(await idsOf({ parent_id: year.id })).toEqual([april.id])
  expect(await idsOf({ owner_employee_id: "employee-1", status: "active" })).toEqual([april.id])
  expect(await idsOf({ channel: "other" })).toEqual([])
  expect(await idsOf({ search: "APRIL" })).toEqual([])
  expect(await idsOf({ search: "spring" })).toEqual([april.id])
  expect(await idsOf({ channel: "email" })).toEqual([undated.id])
  expect(await idsOf({ starts_from: "2027-04-02" })).toEqual([april.id])
  expect(await idsOf({ starts_until: "2027-04-01" })).toEqual([year.id])
  expect(await idsOf({ id: april.id, history: true })).toEqual([april.id, april.id])
})

test("親を何段でもたどり、付け替える前の親はたどらない", async () => {
  const { campaigns, save } = await setup()
  const chain = [await save({})]

  for (let depth = 0; depth < 60; depth++) {
    chain.push(await save({ parent_id: chain.at(-1)!.id }))
  }

  const top = chain[0]!
  const bottom = chain.at(-1)!
  expect(await campaigns.isUnder(bottom.id, top.id)).toBe(true)
  expect(await campaigns.isUnder(top.id, bottom.id)).toBe(false)
  expect(await campaigns.isUnder(top.id, top.id)).toBe(true)

  const moved = chain[30]!
  await save({ ...moved, expected_revision: 1, parent_id: null })
  expect(await campaigns.isUnder(bottom.id, top.id)).toBe(false)
  expect(await campaigns.isUnder(bottom.id, moved.id)).toBe(true)
  expect(await campaigns.hasChildren(chain[29]!.id)).toBe(false)
  expect(await campaigns.hasChildren(moved.id)).toBe(true)
})

test("二つのキャンペーンが同時に互いを親にしても、片方だけが保存される", async () => {
  const { campaigns, attempt, save } = await setup()
  const first = await save({})
  const second = await save({})
  const results = await Promise.all([
    attempt({ ...first, expected_revision: 1, parent_id: second.id }),
    attempt({ ...second, expected_revision: 1, parent_id: first.id }),
  ])
  expect(results.filter((result) => "revision" in result)).toHaveLength(1)
  expect(results.find((result) => !("revision" in result))).toMatchObject({
    code: "reference_unavailable",
  })
  const nested = await Promise.all([
    campaigns.isUnder(first.id, second.id),
    campaigns.isUnder(second.id, first.id),
  ])
  expect(nested.toSorted()).toEqual([false, true])
})

test("子の有無と祖先は、全件を読まずに索引で引く", async () => {
  const { db, issued, campaigns, save } = await setup()
  const parent = await save({})
  const child = await save({ parent_id: parent.id })
  issued.length = 0
  await campaigns.hasChildren(parent.id)
  await campaigns.isUnder(child.id, parent.id)
  expect(issued).toHaveLength(2)

  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => parent.id))
      .all<{ detail: string }>()
    const details = plan.results.map((row) => row.detail)
    expect(details.some((detail) => detail.startsWith("SEARCH campaign_revisions"))).toBe(true)
    expect(details.filter((detail) => detail.startsWith("SCAN campaign_revisions"))).toEqual([])
  }
})

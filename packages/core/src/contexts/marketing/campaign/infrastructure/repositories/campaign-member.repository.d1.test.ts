import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { CampaignEntity } from "@open-base/core/marketing/campaign/domain/entities/campaign.entity"
import { CampaignChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-change.value"
import { CampaignMemberChangeValue } from "@open-base/core/marketing/campaign/domain/values/campaign-member-change.value"
import { CampaignMemberRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign-member.repository"
import { CampaignRepository } from "@open-base/core/marketing/campaign/infrastructure/repositories/campaign.repository"
import { IsCampaignMember } from "@open-base/core/marketing/campaign/interface/queries/is-campaign-member"
import { ReadCampaignSummaries } from "@open-base/core/marketing/campaign/interface/queries/read-campaign-summaries"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"

const page = { offset: 0, limit: 100 }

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
  const members = new CampaignMemberRepository(context)

  const createCampaign = async (parent_id: string | null = null) => {
    const version = new CampaignChangeValue(campaignOf({ parent_id }))
    await campaigns.save(new CampaignEntity({ version }), crypto.randomUUID())
    return version.id
  }

  const add = (campaign_id: string, ids: readonly string[], type: "lead" | "person" = "lead") =>
    members.add(
      { campaign_id, assignee_employee_id: null, members: ids.map((id) => ({ type, id })) },
      crypto.randomUUID(),
    )

  /** 読んだ番号から状態を直す。 */
  const change = async (
    campaign_id: string,
    id: string,
    extra: Partial<ConstructorParameters<typeof CampaignMemberChangeValue>[0]>,
  ) => {
    const { latest } = await members.load({ campaign_id, type: "lead", id }, "")
    const member = latest!.change(
      new CampaignMemberChangeValue({
        campaign_id,
        type: "lead",
        id,
        expected_revision: latest!.revision,
        status: "pending",
        responded_on: null,
        assignee_employee_id: null,
        ...extra,
      }),
    )

    if (member instanceof Error) {
      throw member
    }

    return members.save(member, crypto.randomUUID())
  }

  return { db, issued, context, campaigns, members, createCampaign, add, change }
}

const idsOf = (count: number) => Array.from({ length: count }, () => crypto.randomUUID())

test("一万人を超える相手を一度に足し、送り直しても増えず、居る相手の行を変えない", async () => {
  const { issued, context, members, createCampaign, add, change } = await setup()
  const campaign = await createCampaign()
  const ids = idsOf(10_001)
  issued.length = 0
  expect(await add(campaign, ids)).toBe(10_001)
  expect(issued.filter((query) => query.startsWith("INSERT INTO"))).toHaveLength(2)

  await change(campaign, ids[0]!, { status: "done", responded_on: "2027-04-02" })
  expect(await add(campaign, [...ids, ids[0]!])).toBe(0)
  expect(await add(campaign, [])).toBe(0)
  expect(await new ReadCampaignSummaries(context).execute({ ids: [campaign] })).toEqual([
    { campaign_id: campaign, members: 10_001, pending: 10_000, working: 0, done: 1, responded: 1 },
  ])
  expect(await members.list({ ...page, campaign_id: campaign, status: "done" })).toMatchObject([
    { type: "lead", id: ids[0], revision: 2, responded_on: "2027-04-02", channel: "call" },
  ])
})

test("人数は、下に置いたキャンペーンを何段でも足し、付け替えた後は元の親に数えない", async () => {
  const { context, campaigns, createCampaign, add, change } = await setup()
  const year = await createCampaign()
  const spring = await createCampaign(year)
  const april = await createCampaign(spring)
  const empty = await createCampaign()
  const [first, second] = idsOf(2) as [string, string]
  await add(spring, [first])
  await add(april, [first, second])
  await change(april, first, { status: "working" })

  const read = async () =>
    new Map(
      (await new ReadCampaignSummaries(context).execute({ ids: [year, spring, empty] })).map(
        ({ campaign_id, ...summary }) => [campaign_id, summary],
      ),
    )
  const before = await read()
  expect(before.get(year)).toEqual({ members: 3, pending: 2, working: 1, done: 0, responded: 0 })
  expect(before.get(spring)).toEqual(before.get(year))
  expect(before.get(empty)).toMatchObject({ members: 0, pending: 0 })

  const version = new CampaignChangeValue(
    campaignOf({ id: april, expected_revision: 1, parent_id: empty }),
  )
  await campaigns.save(new CampaignEntity({ version }), crypto.randomUUID())
  const after = await read()
  expect(after.get(year)?.members).toBe(1)
  expect(after.get(empty)?.members).toBe(2)
})

test("同じ相手を同時に直した二つは片方だけが通り、消した後の書き込みは居ない相手として断る", async () => {
  const { members, createCampaign, add } = await setup()
  const campaign = await createCampaign()
  const [id] = idsOf(1) as [string]
  await add(campaign, [id])
  const key = { campaign_id: campaign, type: "lead" as const, id }
  const { latest } = await members.load(key, "")
  const working = latest!.change(
    new CampaignMemberChangeValue({
      ...key,
      expected_revision: 1,
      status: "working",
      responded_on: null,
      assignee_employee_id: null,
    }),
  )

  if (working instanceof Error) {
    throw working
  }

  const results = await Promise.all([1, 2].map(() => members.save(working, crypto.randomUUID())))
  expect(results).toContainEqual({ revision: 2 })
  expect(results.find((result) => result instanceof Error)).toMatchObject({
    code: "campaign_member_revision_conflict",
  })

  expect(await members.delete({ ...key, expected_revision: 1 })).toMatchObject({
    code: "campaign_member_revision_conflict",
  })
  expect(await members.delete({ ...key, expected_revision: 2 })).toEqual(key)
  expect(await members.delete({ ...key, expected_revision: 2 })).toMatchObject({
    code: "campaign_member_not_found",
  })
  expect(await members.save(working, crypto.randomUUID())).toMatchObject({
    code: "campaign_member_not_found",
  })
})

test("キャンペーンを消すと名簿も消えて後から足せず、読んだ後に版が進んでいれば名簿も残る", async () => {
  const { context, campaigns, createCampaign, add } = await setup()
  const [campaign, other] = [await createCampaign(), await createCampaign()]
  const [first, second] = idsOf(2) as [string, string]
  await add(campaign, [first, second])
  await add(other, [second])
  const isMember = (id: string) => new IsCampaignMember(context).execute({ type: "lead", id })

  expect(await campaigns.delete({ id: campaign, expected_revision: 2 })).toMatchObject({
    code: "catalog_revision_conflict",
  })
  expect(await isMember(first)).toBe(true)
  expect(await campaigns.delete({ id: campaign, expected_revision: 1 })).toMatchObject({
    deleted_revisions: 1,
  })
  expect(await isMember(first)).toBe(false)
  expect(await isMember(second)).toBe(true)
  expect(await add(campaign, [first])).toMatchObject({ code: "campaign_not_found" })
  expect(await isMember(first)).toBe(false)
  expect(await new IsCampaignMember(context).execute({ type: "person", id: second })).toBe(false)
})

test("名簿、集計、相手からの逆引き、名簿ごとの削除は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, campaigns, members, createCampaign, add } = await setup()
  const campaign = await createCampaign()
  const [id] = idsOf(1) as [string]
  await add(campaign, [id])

  const planOf = async (run: () => Promise<unknown>) => {
    issued.length = 0
    await run()
    const query = issued.find((statement) => statement.includes('"campaign_members"'))!
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => "[]"))
      .all<{ detail: string }>()
    return plan.results.map((row) => row.detail).join("\n")
  }

  const next = await planOf(() =>
    members.list({ ...page, campaign_id: campaign, status: "pending" }),
  )
  expect(next).toMatch(/SEARCH member USING INDEX campaign_members_campaign/)
  expect(next).not.toContain("TEMP B-TREE")
  expect(await planOf(() => members.list({ ...page, campaign_id: campaign }))).not.toContain(
    "TEMP B-TREE",
  )
  expect(await planOf(() => members.list({ ...page, member: { type: "lead", id } }))).toMatch(
    /SEARCH member USING PRIMARY KEY \(type=\? AND record_id=\?\)/,
  )
  const summary = await planOf(() =>
    new ReadCampaignSummaries(context).execute({ ids: [campaign] }),
  )
  expect(summary).toMatch(/SEARCH member USING COVERING INDEX campaign_members_campaign/)
  expect(summary).toMatch(/SEARCH child USING INDEX campaign_parent/)
  expect(await planOf(() => new IsCampaignMember(context).execute({ type: "lead", id }))).toMatch(
    /SEARCH campaign_members USING PRIMARY KEY/,
  )
  expect(await planOf(() => campaigns.delete({ id: campaign, expected_revision: 1 }))).toMatch(
    /SEARCH campaign_members USING (COVERING )?INDEX campaign_members_campaign/,
  )
})

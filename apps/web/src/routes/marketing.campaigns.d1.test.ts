import { expect, test } from "vitest"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

const permissions = ["campaign:read", "campaign:write"]

type Json = Record<string, unknown>
type Page = { data: Json[]; next_offset: number | null }

async function setup(granted: string[] = permissions) {
  const api = await employedApiFixture("/", "campaign", granted)
  const save = async (body: Json, key?: string) => {
    const response = await api.call("marketing/campaigns", body, key)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "") => {
    const response = await api.call(`marketing/campaigns?${query}`)
    expect(response.status).toBe(200)
    return (await response.json()) as Page
  }
  const remove = (id: string, revision: number) =>
    deleteRecord(api.call, `marketing/campaigns/${id}`, revision)
  return { ...api, save, list, remove }
}

test("機能と権限を求め、作成、訂正、履歴、再送、同時の訂正を扱い、監査は残さない", async () => {
  const { call, save, list, grant, db } = await setup([])
  const campaign = campaignOf({ starts_on: "2027-04-01" })
  expect((await call("marketing/campaigns", undefined, undefined, "lead")).status).toBe(404)
  expect((await call("marketing/campaigns")).status).toBe(403)
  await grant("campaign:read").run()
  expect(await list()).toEqual({ data: [], next_offset: null })
  expect((await save(campaign)).status).toBe(403)
  await grant("campaign:write").run()

  const key = crypto.randomUUID()
  expect(await save(campaign, key)).toEqual({ status: 200, id: campaign.id, revision: 1 })
  expect(await save(campaign, key)).toEqual({ status: 200, id: campaign.id, revision: 1 })
  expect(await save({ ...campaign, name: "Other" }, key)).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })
  const edits = await Promise.all(
    ["First", "Second"].map((name) => save({ ...campaign, expected_revision: 1, name })),
  )
  expect(new Set(edits.map((edit) => edit.status))).toEqual(new Set([200, 409]))
  expect(edits.find((edit) => edit.status === 409)).toMatchObject({
    error: "campaign_revision_conflict",
  })
  expect((await list(`id=${campaign.id}&history=true`)).data.map((row) => row.revision)).toEqual([
    2, 1,
  ])
  const audited = db.prepare(
    "SELECT count(*) AS count FROM system_audit_events WHERE action LIKE 'campaign.%'",
  )
  expect(await audited.first("count")).toBe(0)

  const { note: _note, ...partial } = campaign
  for (const body of [
    partial,
    { ...campaign, ends_on: "2027-03-31" },
    { ...campaign, parent_id: campaign.id },
  ]) {
    expect((await call("marketing/campaigns", body)).status).toBe(400)
  }
})

test("親は記録されたものに限り、輪になる付け替えと、同時に互いを親にする片方を断る", async () => {
  const { save, list, remove } = await setup()
  const [year, spring, april] = [campaignOf(), campaignOf(), campaignOf()]
  expect(await save({ ...spring, parent_id: year.id })).toMatchObject({
    status: 409,
    error: "campaign_parent_unavailable",
  })
  expect((await save(year)).status).toBe(200)
  expect((await save({ ...spring, parent_id: year.id })).status).toBe(200)
  expect((await save({ ...april, parent_id: spring.id })).status).toBe(200)
  expect(await save({ ...year, expected_revision: 1, parent_id: april.id })).toMatchObject({
    status: 409,
    error: "campaign_cycle",
  })
  expect((await list(`parent_id=${year.id}`)).data.map((row) => row.id)).toEqual([spring.id])

  expect(await remove(spring.id, 1)).toMatchObject({ status: 409, error: "campaign_referenced" })
  expect(await remove(april.id, 1)).toMatchObject({ status: 200 })
  expect(await remove(spring.id, 1)).toMatchObject({ status: 200 })
  expect(await remove(spring.id, 1)).toMatchObject({ status: 404, error: "campaign_not_found" })

  const pair = [campaignOf(), campaignOf()] as const
  expect((await save(pair[0])).status).toBe(200)
  expect((await save(pair[1])).status).toBe(200)
  const crossed = await Promise.all([
    save({ ...pair[0], expected_revision: 1, parent_id: pair[1].id }),
    save({ ...pair[1], expected_revision: 1, parent_id: pair[0].id }),
  ])
  expect(crossed.map((result) => result.status).toSorted()).toEqual([200, 409])
  expect(crossed.find((result) => result.status === 409)).toMatchObject({ error: "campaign_cycle" })
})

test("担当者は在籍する従業員に限り、ほかの人の作ったキャンペーンも直せて消せる", async () => {
  const { save, remove, person } = await setup()
  expect(await save(campaignOf({ owner_employee_id: "unknown" }))).toMatchObject({
    status: 409,
    error: "campaign_owner_unavailable",
  })
  const campaign = campaignOf({ owner_employee_id: person.employeeId })
  expect(await save(campaign)).toMatchObject({ status: 200 })
  expect(await remove(campaign.id, 2)).toMatchObject({
    status: 409,
    error: "campaign_revision_conflict",
  })
  expect(await remove(campaign.id, 1)).toMatchObject({
    status: 200,
    body: { id: campaign.id, deleted_revisions: 1 },
  })
})

test("商談の数と額は、キャンペーンで絞った商談の一覧と親でも一致し、商談を読めない人には返さない", async () => {
  const features = "campaign,opportunity"
  const { call, grant } = await employedApiFixture("/", features, [
    ...permissions,
    "opportunity:write",
    "opportunity:stage",
  ])
  const [year, spring, autumn] = [campaignOf(), campaignOf(), campaignOf()]
  for (const campaign of [year, { ...spring, parent_id: year.id }, autumn]) {
    expect((await call("marketing/campaigns", campaign)).status).toBe(200)
  }
  const ids = [year.id, spring.id, autumn.id]
  const summarize = async (enabled = features) => {
    const query = ids.map((id) => `campaign_id=${id}`).join("&")
    const response = await call(
      `marketing/campaigns/summaries?${query}`,
      undefined,
      undefined,
      enabled,
    )
    expect(response.status).toBe(200)
    const { data } = (await response.json()) as Page
    return new Map(data.map((row) => [row.campaign_id, row]))
  }
  expect((await summarize()).get(year.id)).toMatchObject({ members: 0, opportunities: null })
  await grant("opportunity:read").run()
  expect((await summarize("campaign")).get(year.id)).toMatchObject({ opportunities: null })

  const open = await registerOpportunityStage(call)
  const lost = await registerOpportunityStage(call, { outcome: "lost", probability: 0 })
  const dealOf = (stage_id: string, campaign_id: string, amount_yen: number | null) => ({
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id,
    close_on: null,
    amount_yen,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    campaign_id,
    expected_revision: 0,
  })
  const moved = dealOf(open.id, spring.id, 700)
  for (const deal of [
    dealOf(open.id, year.id, 100),
    dealOf(open.id, spring.id, null),
    dealOf(lost.id, spring.id, 30),
    moved,
    { ...moved, campaign_id: autumn.id, expected_revision: 1 },
  ]) {
    expect((await call("commerce/opportunities", deal)).status).toBe(200)
  }

  const summaries = await summarize()
  const none = { won: 0, won_amount_yen: 0 }
  expect(summaries.get(year.id)?.opportunities).toEqual({
    ...none,
    open: 2,
    open_amount_yen: 100,
    lost: 1,
    lost_amount_yen: 30,
  })
  for (const id of ids) {
    const listed = (await (await call(`commerce/opportunities?campaign_id=${id}`)).json()) as Page
    const counted = summaries.get(id)?.opportunities as Record<string, number>
    expect(counted.open! + counted.won! + counted.lost!).toBe(listed.data.length)
    expect(counted.open_amount_yen! + counted.won_amount_yen! + counted.lost_amount_yen!).toBe(
      listed.data.reduce((sum, deal) => sum + Number(deal.amount_yen ?? 0), 0),
    )
  }
  expect(summaries.get(spring.id)?.opportunities).toMatchObject({ open: 1, lost: 1 })
  expect(summaries.get(autumn.id)?.opportunities).toMatchObject({ open: 1, open_amount_yen: 700 })

  // 下のキャンペーンを読むので、絞るにはキャンペーンを読めることが要る。
  expect(
    (
      await call(
        `commerce/opportunities?campaign_id=${year.id}`,
        undefined,
        undefined,
        "opportunity",
      )
    ).status,
  ).toBe(403)
})

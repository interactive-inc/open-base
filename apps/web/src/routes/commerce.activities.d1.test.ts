import { expect, test } from "vitest"
import type { z } from "zod"
import type { activityInputSchema } from "@/api/http/commerce/activity-input"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

const features = "activity,opportunity,contract,counterparty,person,organization,lead,campaign"
const path = "commerce/activities"

type Api = Awaited<ReturnType<typeof employedApiFixture>>

type Activity = z.input<typeof activityInputSchema>

const activityOf = (change: Partial<Activity>): Activity => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Call",
  channel: "call",
  status: "planned",
  outcome: null,
  owner_employee_id: null,
  activity_on: "2099-01-10",
  starts_at: null,
  ends_at: null,
  location: null,
  references: [],
  notes: "",
  ...change,
})

/** 人物を一人、APIで登録する。 */
async function registerPerson({ call }: Api) {
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example",
    kana: null,
    status: "active",
  }
  expect((await call("external/people", person)).status).toBe(200)
  return { type: "person" as const, id: person.id }
}

async function registerOrganization({ call }: Api) {
  const organization = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example",
    aliases: [],
    corporate_number: null,
    status: "active",
  }
  expect((await call("external/organizations", organization)).status).toBe(200)
  return { type: "organization" as const, id: organization.id }
}

async function answer(response: Response | Promise<Response>) {
  const received = await response
  const body = (await received.json()) as Record<string, unknown>
  return { status: received.status, ...body }
}

test("商談の無い予定を作り、済みに直し、相手を足し、消すまでを番号と冪等キーで守る", async () => {
  const api = await employedApiFixture("/", features, [
    "activity:read",
    "activity:write",
    "person:read",
    "person:write",
    "organization:read",
    "organization:write",
  ])
  const { call, person } = api
  const [client, company] = [await registerPerson(api), await registerOrganization(api)]
  const planned = activityOf({
    owner_employee_id: person.employeeId,
    // 会社の時間帯では翌日になる。
    activity_on: "2099-01-01",
    starts_at: "2099-01-09T15:30:00Z",
    references: [client, { type: "employee", id: person.employeeId }],
  })
  const key = crypto.randomUUID()
  for (const attempt of [1, 2]) {
    expect(await answer(call(path, planned, key)), `attempt ${attempt}`).toEqual({
      status: 200,
      id: planned.id,
      revision: 1,
    })
  }
  expect(await answer(call(path, { ...planned, name: "Other" }, key))).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })
  expect(await answer(call(`${path}?status=planned&reference=person:${client.id}`))).toMatchObject({
    data: [
      {
        id: planned.id,
        revision: 1,
        activity_on: "2099-01-10",
        starts_at: "2099-01-09T15:30:00.000Z",
        references: planned.references,
      },
    ],
    next_offset: null,
  })

  const done = {
    ...planned,
    expected_revision: 1,
    status: "done",
    outcome: "connected",
    activity_on: "2020-01-10",
    starts_at: null,
    references: [company, client],
    notes: "Agreed\n",
  }
  expect(await answer(call(path, { ...done, activity_on: "2099-01-10" }))).toMatchObject({
    status: 422,
    error: "activity_done_after_today",
  })
  const attempts = await Promise.all([call(path, done), call(path, done)])
  expect(attempts.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await answer(call(`${path}?id=${planned.id}`))).toMatchObject({
    data: [{ revision: 2, status: "done", references: [company, client], notes: "Agreed\n" }],
  })
  expect(
    await answer(
      call(`${path}?reference=person:${client.id}&reference=organization:${company.id}`),
    ),
  ).toMatchObject({ data: [{ id: planned.id }] })

  const target = `${path}/${planned.id}`
  expect(await deleteRecord(call, target, 1)).toMatchObject({
    status: 409,
    error: "activity_revision_conflict",
  })
  expect(await deleteRecord(call, target, 2)).toMatchObject({
    status: 200,
    body: { id: planned.id },
  })
  expect((await deleteRecord(call, target, 2)).status).toBe(404)
  expect(await answer(call(path, { ...done, expected_revision: 2 }))).toMatchObject({
    status: 404,
    error: "activity_not_found",
  })
})

test("指す記録は、その台帳を読める人だけが指せ、無い記録と無い従業員は断る", async () => {
  const { call, grant, person } = await employedApiFixture("/", features, ["activity:read"])
  const refer = (type: Activity["references"][number]["type"], id: string = crypto.randomUUID()) =>
    activityOf({
      references: type === "employee" ? [{ type, id }, contact] : [{ type, id }],
    })
  const contact = { type: "person", id: crypto.randomUUID() } as const
  expect((await call(path, refer("person"))).status).toBe(403)
  await grant("activity:write").run()
  for (const type of [
    "person",
    "organization",
    "lead",
    "opportunity",
    "contract",
    "campaign",
  ] as const) {
    const reference = refer(type)
    expect(await answer(call(path, reference))).toMatchObject({
      status: 403,
      error: `${type}_reference_forbidden`,
    })
    await grant(`${type}:read`).run()
    expect(await answer(call(path, reference, undefined, "activity"))).toMatchObject({
      status: 403,
      error: `${type}_reference_forbidden`,
    })
    expect(await answer(call(path, reference))).toMatchObject({
      status: 409,
      error: "activity_reference_unavailable",
    })
  }
  await grant("person:write").run()
  await call("external/people", {
    id: contact.id,
    expected_revision: 0,
    name: "Example",
    kana: null,
    status: "active",
  })
  expect(await answer(call(path, refer("employee", "employee:1")))).toMatchObject({
    status: 409,
    error: "activity_reference_unavailable",
  })
  expect((await call(path, refer("employee", person.employeeId))).status).toBe(200)
  expect(
    await answer(
      call(path, activityOf({ references: [contact], owner_employee_id: "employee:1" })),
    ),
  ).toMatchObject({ status: 409, error: "activity_owner_unavailable" })
})

test("活動の権限が無い人には、一覧も記録も削除も断る", async () => {
  const { call, person, fixture } = await employedApiFixture("/", features, [
    "activity:read",
    "activity:write",
  ])
  const outsider = fixture.people.find((item) => item.accountId !== person.accountId)!
  const as = [undefined, undefined, undefined, outsider] as const
  expect((await call(path, undefined, ...as)).status).toBe(403)
  const record = activityOf({ references: [{ type: "person", id: crypto.randomUUID() }] })
  expect((await call(path, record, ...as)).status).toBe(403)
  expect((await deleteRecord(call, `${path}/${record.id}`, 1, outsider)).status).toBe(403)
  expect((await call(path, undefined, undefined, "person")).status).toBe(404)
})

test("活動が指す人物、組織、リード、キャンペーン、商談は、活動を消すか付け替えるまで消せない", async () => {
  const written = ["activity", "person", "organization", "lead", "campaign", "opportunity"]
  const api = await employedApiFixture("/", features, [
    "opportunity:stage",
    ...written.flatMap((key) => [`${key}:read`, `${key}:write`]),
  ])
  const { call } = api
  const [lead, campaign] = [leadOf(), campaignOf()]
  expect((await call("marketing/leads", lead)).status).toBe(200)
  expect((await call("marketing/campaigns", campaign)).status).toBe(200)
  const opportunity = { type: "opportunity", id: crypto.randomUUID() } as const
  await call("commerce/opportunities", {
    id: opportunity.id,
    expected_revision: 0,
    name: "Example",
    customer_id: null,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
  })
  const targets = [
    { reference: await registerPerson(api), root: "external/people" },
    { reference: await registerOrganization(api), root: "external/organizations" },
    { reference: { type: "lead", id: lead.id }, root: "marketing/leads" },
    { reference: { type: "campaign", id: campaign.id }, root: "marketing/campaigns" },
    { reference: opportunity, root: "commerce/opportunities" },
  ] as const
  const activity = activityOf({ references: targets.map((target) => target.reference) })
  expect((await call(path, activity)).status).toBe(200)
  for (const { reference, root } of targets) {
    expect(await deleteRecord(call, `${root}/${reference.id}`, 1)).toMatchObject({
      status: 409,
      error: `${reference.type}_referenced`,
    })
  }
  const kept = { ...activity, expected_revision: 1, references: [opportunity] }
  expect((await call(path, kept)).status).toBe(200)
  for (const { reference, root } of targets.slice(0, -1)) {
    expect((await deleteRecord(call, `${root}/${reference.id}`, 1)).status).toBe(200)
  }
  expect((await deleteRecord(call, `${path}/${activity.id}`, 2)).status).toBe(200)
  expect((await deleteRecord(call, `commerce/opportunities/${opportunity.id}`, 1)).status).toBe(200)
})

test("一覧は知らない種類の記録と、範囲を決めない文字の検索を断る", async () => {
  const { call } = await employedApiFixture("/", features, ["activity:read"])
  const status = async (query: string) => (await call(`${path}?${query}`)).status
  const id = crypto.randomUUID()
  for (const query of [
    "reference=person",
    "reference=person:1",
    "reference=employees",
    `reference=offering:${id}`,
    `reference=person:${id}:1`,
    "search=call",
    "search=call&from=2025-01-01",
    "search=call&from=2025-01-01&to=2026-06-01",
    "history=true",
  ]) {
    expect(await status(query), query).toBe(400)
  }
  for (const query of [
    `search=call&reference=person:${id}`,
    "search=call&owner_employee_id=employee:1",
    "search=call&reference=employee:employee:1",
    "search=call&from=2025-01-01&to=2025-12-31",
    "from=2025-01-01",
    "outcome=absent",
  ]) {
    expect(await status(query), query).toBe(200)
  }
})

test("相手ごとと期間ごとの件数は、活動を見られる人だけに返し、無い記録には有無を答えずに空を返す", async () => {
  const api = await employedApiFixture("/", features, [
    "activity:write",
    "person:read",
    "person:write",
  ])
  const { call, grant, person } = api
  const unknown = crypto.randomUUID()
  const paths = [`${path}/summaries?reference=person:${unknown}`, `${path}/counts`]
  for (const target of paths) {
    expect((await call(target)).status).toBe(403)
    expect((await call(target, undefined, undefined, "person")).status).toBe(404)
  }

  await grant("activity:read").run()
  const client = await registerPerson(api)
  const owned = { owner_employee_id: person.employeeId, references: [client] }
  const missed = { ...owned, status: "done", outcome: "unanswered" } as const
  for (const activity of [
    activityOf({ ...missed, activity_on: "2020-01-10" }),
    activityOf({ ...missed, activity_on: "2020-01-31" }),
    activityOf({ ...owned, activity_on: "2099-01-10" }),
  ]) {
    expect((await call(path, activity)).status).toBe(200)
  }

  const missedCalls = { channel: "call", status: "done", outcome: "unanswered", count: 2 }
  const query = `reference=person:${client.id}&reference=person:${unknown}`
  const { data: summaries } = (await answer(call(`${path}/summaries?${query}`))) as {
    data?: { id: string }[]
  }
  expect(summaries).toHaveLength(2)
  expect(summaries?.find((summary) => summary.id === unknown)).toEqual({
    type: "person",
    id: unknown,
    last_on: null,
    next_on: null,
    counts: [],
  })
  expect(summaries?.find((summary) => summary.id === client.id)).toMatchObject({
    last_on: "2020-01-31",
    next_on: "2099-01-10",
    counts: expect.arrayContaining([
      missedCalls,
      { channel: "call", status: "planned", outcome: null, count: 1 },
    ]),
  })
  expect(
    await answer(call(`${path}/summaries?reference=person:${client.id}&from=2020-01-31`)),
  ).toMatchObject({ data: [{ counts: expect.arrayContaining([{ ...missedCalls, count: 1 }]) }] })
  expect(await answer(call(`${path}/counts?from=2020-01-01&to=2020-01-31`))).toEqual({
    status: 200,
    data: [{ owner_employee_id: person.employeeId, ...missedCalls }],
  })

  const many = Array.from({ length: 101 }, () => `reference=person:${unknown}`).join("&")
  for (const target of [
    `${path}/summaries`,
    `${path}/summaries?reference=offering:${unknown}`,
    `${path}/summaries?${many}`,
    `${path}/counts?from=2020-01`,
  ]) {
    expect((await call(target)).status, target.slice(0, 60)).toBe(400)
  }
})

test("リードへの電話を、人物と組織の無いまま記録し、リードとキャンペーンのどちらからも引ける", async () => {
  const { call } = await employedApiFixture("/", features, [
    "activity:read",
    "activity:write",
    "lead:read",
    "lead:write",
    "campaign:read",
    "campaign:write",
  ])
  const [lead, campaign] = [leadOf(), campaignOf()]
  expect((await call("marketing/leads", lead)).status).toBe(200)
  expect((await call("marketing/campaigns", campaign)).status).toBe(200)
  const references = [
    { type: "lead", id: lead.id },
    { type: "campaign", id: campaign.id },
  ] as const
  const missed = activityOf({
    status: "done",
    outcome: "absent",
    activity_on: "2020-01-10",
    references: [...references],
  })
  expect((await call(path, missed)).status).toBe(200)
  for (const { type, id } of references) {
    expect(await answer(call(`${path}?reference=${type}:${id}`))).toMatchObject({
      data: [{ id: missed.id, references }],
    })
    expect(await answer(call(`${path}/summaries?reference=${type}:${id}`))).toMatchObject({
      data: [
        {
          type,
          id,
          last_on: "2020-01-10",
          next_on: null,
          counts: [{ channel: "call", status: "done", outcome: "absent", count: 1 }],
        },
      ],
    })
  }
})

import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

const path = "commerce/opportunities"
const stages = "commerce/opportunities/stages"
const features = "opportunity,quotation,order,counterparty,organization"

test("商談を作り、受注と失注にし、進行中に戻すのを、版と権限で保護する", async () => {
  const { subjectOf, call, grant } = await employedApiFixture("/", features, [
    "opportunity:read",
    "opportunity:write",
    "counterparty:write",
    "organization:read",
  ])
  const refusal = async (body: unknown) => {
    const response = await call(path, body)
    return { status: response.status, text: await response.text() }
  }
  const refused = (status: number, code: string) => ({
    status,
    text: expect.stringContaining(code),
  })
  const draft = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id: crypto.randomUUID(),
    close_on: null,
    expected_revision: 0,
  }
  const party = { id: crypto.randomUUID(), name: "Buyer", status: "active", expected_revision: 0 }
  expect((await call(path, draft, undefined, "none")).status).toBe(404)
  // 段階を登録するまで、商談は作れない。
  expect(await refusal(draft)).toMatchObject(refused(409, "opportunity_stage_unavailable"))
  const first = await registerOpportunityStage(call)
  const later = await registerOpportunityStage(call, { probability: 60, position: 2 })
  const won = await registerOpportunityStage(call, { outcome: "won", probability: 100 })
  const lost = await registerOpportunityStage(call, { outcome: "lost", probability: 0 })
  const lead = { ...draft, stage_id: first.id }
  expect((await call(path, lead)).status).toBe(200)

  const advanced = { ...lead, customer_id: party.id, stage_id: later.id, expected_revision: 1 }
  expect((await call(path, advanced)).status).toBe(403)
  await grant("counterparty:read").run()
  expect(await refusal(advanced)).toMatchObject(refused(409, "opportunity_customer_unavailable"))
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(path, advanced, key)).json()).toMatchObject({ revision: 2 })
  }
  expect((await call(path, { ...advanced, name: "Other" }, key)).status).toBe(409)
  expect(
    await refusal({ ...advanced, customer_id: crypto.randomUUID(), expected_revision: 2 }),
  ).toMatchObject(refused(409, "opportunity_customer_fixed"))

  const closing = { ...advanced, stage_id: won.id, expected_revision: 2 }
  expect(await refusal(closing)).toMatchObject(refused(422, "opportunity_won_incomplete"))
  const close = { ...closing, close_on: "2027-04-01" }
  const attempts = await Promise.all([call(path, close), call(path, close)])
  expect(attempts.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await refusal({ ...close, expected_revision: 3, loss_reason: "Budget" })).toMatchObject(
    refused(422, "opportunity_loss_reason_unexpected"),
  )
  const loss = {
    ...advanced,
    stage_id: lost.id,
    expected_revision: 3,
    loss_reason: "Budget".repeat(1000),
  }
  expect((await call(path, loss)).status).toBe(200)
  expect((await call(path, { ...advanced, expected_revision: 4 })).status).toBe(200)
  expect(await (await call(`${path}?history=true&id=${lead.id}`)).json()).toMatchObject({
    data: [
      { stage_id: later.id, revision: 5 },
      { stage_id: lost.id, loss_reason: loss.loss_reason },
      { stage_id: won.id, close_on: "2027-04-01" },
      { stage_id: later.id },
      { stage_id: first.id, amount_yen: null },
    ],
  })
})

test("段階は会社が並べ、使う段階を替えても今いる商談は残り、商談が指す段階は消せない", async () => {
  const { call, db } = await employedApiFixture("/", features, [
    "opportunity:read",
    "opportunity:write",
  ])
  const list = async (query = "") =>
    ((await (await call(`${stages}${query}`)).json()) as { data: Record<string, unknown>[] }).data
  const save = async (body: unknown, key?: string) => {
    const response = await call(stages, body, key)
    return { status: response.status, text: await response.text() }
  }
  expect(await list()).toEqual([])
  const first = await registerOpportunityStage(call, { name: "First meeting", position: 2 })
  const second = await registerOpportunityStage(call, { name: "Proposal", position: 1 })
  expect((await list()).map((stage) => stage.name)).toEqual(["Proposal", "First meeting"])
  expect((await list("?limit=1&offset=1")).map((stage) => stage.name)).toEqual(["First meeting"])
  expect((await list("?search=PROPO")).map((stage) => stage.name)).toEqual(["Proposal"])

  // 並びは一つずつ替え、途中で同じ番号になってよい。
  const moved = { ...first, expected_revision: 1, position: 1, name: "Discovery" }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await save(moved, key)).toEqual({
      status: 200,
      text: JSON.stringify({ id: first.id, revision: 2 }),
    })
  }
  expect((await save({ ...moved, name: "Other" }, key)).status).toBe(409)
  expect((await save({ ...second, expected_revision: 1, position: 2 })).status).toBe(200)
  expect((await list()).map((stage) => stage.name)).toEqual(["Discovery", "Proposal"])
  expect((await list(`?id=${first.id}&history=true`)).map((stage) => stage.name)).toEqual([
    "Discovery",
    "First meeting",
  ])
  expect(await save({ ...moved, expected_revision: 1 })).toMatchObject({
    status: 409,
    text: expect.stringContaining("opportunity_stage_revision_conflict"),
  })
  expect(
    await save({ ...moved, expected_revision: 2, outcome: "lost", probability: 0 }),
  ).toMatchObject({
    status: 409,
    text: expect.stringContaining("opportunity_stage_outcome_fixed"),
  })
  expect((await save({ ...moved, expected_revision: 2, probability: 101 })).status).toBe(400)
  const attempts = await Promise.all(
    [30, 40].map((probability) => save({ ...moved, expected_revision: 2, probability })),
  )
  expect(attempts.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])

  const deal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example",
    customer_id: null,
    stage_id: first.id,
    close_on: null,
  }
  expect((await call(path, deal)).status).toBe(200)
  expect((await save({ ...moved, expected_revision: 3, status: "inactive" })).status).toBe(200)
  expect((await call(path, { ...deal, id: crypto.randomUUID() })).status).toBe(409)
  expect((await call(path, { ...deal, name: "Renamed", expected_revision: 1 })).status).toBe(200)
  const inStage = async (stage: string) =>
    ((await (await call(`${path}?stage_id=${stage}`)).json()) as { data: { id: string }[] }).data
  expect((await inStage(first.id)).map((item) => item.id)).toEqual([deal.id])
  expect((await call(path, { ...deal, stage_id: second.id, expected_revision: 2 })).status).toBe(
    200,
  )
  expect(await inStage(first.id)).toEqual([])
  expect((await inStage(second.id)).map((item) => item.id)).toEqual([deal.id])
  expect((await call(path, { ...deal, expected_revision: 3 })).status).toBe(409)

  // 過去の版だけが指す段階も消さない。商談を消せば、段階も消せる。
  const remove = (id: string, revision: number) => deleteRecord(call, `${stages}/${id}`, revision)
  expect(await remove(first.id, 4)).toMatchObject({
    status: 409,
    error: "opportunity_stage_referenced",
  })
  expect(await remove(first.id, 3)).toMatchObject({
    status: 409,
    error: "opportunity_stage_revision_conflict",
  })
  expect((await deleteRecord(call, `${path}/${deal.id}`, 3)).status).toBe(200)
  expect(await remove(first.id, 4)).toMatchObject({
    status: 200,
    body: { id: first.id, deleted_revisions: 4 },
  })
  expect(await remove(first.id, 4)).toMatchObject({
    status: 404,
    error: "opportunity_stage_not_found",
  })
  expect(await countAuditEvents(db, "opportunity_stage.record.deleted", first.id)).toBe(0)
})

test("段階を読む権限と直す権限が無ければ断る", async () => {
  const { call, grant } = await employedApiFixture("/", features, ["counterparty:read"])
  expect((await call(stages)).status).toBe(403)
  await grant("opportunity:read").run()
  expect((await call(stages)).status).toBe(200)
  const stage = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "First meeting",
    outcome: "open",
    probability: 10,
    position: 1,
    status: "active",
  }
  expect((await call(stages, stage)).status).toBe(403)
  expect((await deleteRecord(call, `${stages}/${stage.id}`, 1)).status).toBe(403)
  await grant("opportunity:write").run()
  expect((await call(stages, stage, "not-a-uuid")).status).toBe(400)
  expect((await call(stages, stage)).status).toBe(200)
})

test("商談、活動、取引先は理由を省いて書けて消せ、指す記録が残る間と古い版では断る", async () => {
  const { subjectOf, call, db } = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization",
    [
      "opportunity:read",
      "opportunity:write",
      "activity:read",
      "activity:write",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
    ],
  )
  const remove = (path: string, revision: number) => deleteRecord(call, path, revision)
  const party = await subjectOf({
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    expected_revision: 0,
  })
  expect((await call("external/counterparties", party)).status).toBe(200)
  const renamed = { ...party, name: "Buyer Group", expected_revision: 1 }
  expect((await call("external/counterparties", renamed)).status).toBe(200)
  const opportunity = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    expected_revision: 0,
  }
  expect((await call("commerce/opportunities", opportunity)).status).toBe(200)
  const named = { ...opportunity, customer_id: party.id, expected_revision: 1 }
  expect((await call("commerce/opportunities", named)).status).toBe(200)
  const activity = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Call",
    channel: "call",
    status: "done",
    outcome: null,
    owner_employee_id: null,
    activity_on: "2026-01-01",
    starts_at: null,
    ends_at: null,
    location: null,
    references: [{ type: "opportunity", id: opportunity.id }],
    notes: "Discuss",
  }
  expect((await call("commerce/activities", activity)).status).toBe(200)

  const counterparty = `external/counterparties/${party.id}`
  const deal = `commerce/opportunities/${opportunity.id}`
  const log = `commerce/activities/${activity.id}`
  expect(await remove(counterparty, 2)).toMatchObject({
    status: 409,
    error: "counterparty_referenced",
  })
  expect(await remove(deal, 2)).toMatchObject({ status: 409, error: "opportunity_referenced" })
  expect(await remove(deal, 1)).toMatchObject({
    status: 409,
    error: "opportunity_revision_conflict",
  })
  expect(await remove(log, 2)).toMatchObject({ status: 409, error: "activity_revision_conflict" })
  expect(await remove(log, 1)).toMatchObject({
    status: 200,
    body: { id: activity.id },
  })
  expect((await remove(log, 1)).status).toBe(404)
  expect((await remove(deal, 2)).status).toBe(200)
  expect(await remove(counterparty, 1)).toMatchObject({
    status: 409,
    error: "counterparty_revision_conflict",
  })
  expect(await remove(counterparty, 2)).toMatchObject({
    status: 200,
    body: { id: party.id, deleted_revisions: 2 },
  })
  expect(await countAuditEvents(db, "activity.record.deleted", activity.id)).toBe(0)
  expect(await countAuditEvents(db, "opportunity.record.deleted", opportunity.id)).toBe(0)
  expect(await countAuditEvents(db, "customer.record.deleted", party.id)).toBe(1)
  // 消した取引先の主体は、別の取引先に使える。
  const again = { ...party, id: crypto.randomUUID() }
  expect((await call("external/counterparties", again)).status).toBe(200)
})

test("商談、活動、取引先を消す権限が無ければ断る", async () => {
  const { call } = await employedApiFixture("/", "opportunity,activity,counterparty,organization", [
    "opportunity:read",
    "activity:read",
    "counterparty:read",
  ])
  for (const path of ["commerce/opportunities", "commerce/activities", "external/counterparties"]) {
    expect((await deleteRecord(call, `${path}/${crypto.randomUUID()}`, 1)).status).toBe(403)
  }
})

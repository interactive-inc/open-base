import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

test("見込み、商談化、活動、失注と再開を版と権限で保護する", async () => {
  const { subjectOf, call, grant } = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization",
    ["opportunity:read", "opportunity:write", "counterparty:write", "organization:read"],
  )
  const path = "commerce/opportunities",
    log = "commerce/activities"
  const lead = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage: "lead",
    expected_close_on: null,
    expected_revision: 0,
    reason: "Register",
  }
  const party = {
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call(path, lead, undefined, "none")).status).toBe(404)
  expect((await call(path, { ...lead, stage: "qualified" })).status).toBe(400)
  expect((await call(path, lead)).status).toBe(200)
  const qualified = { ...lead, customer_id: party.id, stage: "qualified", expected_revision: 1 }
  expect((await call(path, qualified)).status).toBe(403)
  await grant("counterparty:read").run()
  expect((await call(path, qualified)).status).toBe(409)
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call(path, { ...qualified, stage: "negotiating" })).status).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(path, qualified, key)).json()).toMatchObject({ revision: 2 })
  }
  expect((await call(path, { ...qualified, name: "Other" }, key)).status).toBe(409)
  const activity = {
    id: crypto.randomUUID(),
    opportunity_id: lead.id,
    name: "Call",
    channel: "call",
    occurred_at: "2026-01-01T00:00:00Z",
    notes: "Discuss",
    status: "recorded",
    expected_revision: 0,
    reason: "Record",
  }
  expect((await call(log, activity)).status).toBe(403)
  await grant("activity:read").run()
  await grant("activity:write").run()
  expect((await call(log, { ...activity, opportunity_id: crypto.randomUUID() })).status).toBe(409)
  expect((await call(log, activity)).status).toBe(200)
  const negotiating = { ...qualified, stage: "negotiating", expected_revision: 2 }
  expect((await call(path, { ...negotiating, customer_id: crypto.randomUUID() })).status).toBe(409)
  const attempts = await Promise.all([call(path, negotiating), call(path, negotiating)])
  expect(attempts.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  const lost = { ...qualified, stage: "lost", expected_revision: 3 }
  expect((await call(path, lost)).status).toBe(400)
  expect((await call(path, { ...lost, loss_reason: "Budget" })).status).toBe(200)
  expect((await call(log, { ...activity, id: crypto.randomUUID() })).status).toBe(409)
  const cancellation = { ...activity, expected_revision: 1, status: "void" }
  expect((await call(log, cancellation)).status).toBe(200)
  expect((await call(log, { ...activity, expected_revision: 2 })).status).toBe(409)
  expect((await call(path, { ...qualified, expected_revision: 4 })).status).toBe(200)
  expect(await (await call(path + "?history=true&id=" + lead.id)).json()).toMatchObject({
    data: ["qualified", "lost", "negotiating", "qualified", "lead"].map((stage) => ({ stage })),
  })
  expect(
    (await call(path, { ...qualified, stage: "cancelled", expected_revision: 5 })).status,
  ).toBe(200)
  expect((await call(path, { ...qualified, expected_revision: 6 })).status).toBe(409)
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
    stage: "lead",
    expected_close_on: null,
    expected_revision: 0,
  }
  expect((await call("commerce/opportunities", opportunity)).status).toBe(200)
  const qualified = {
    ...opportunity,
    customer_id: party.id,
    stage: "qualified",
    expected_revision: 1,
  }
  expect((await call("commerce/opportunities", qualified)).status).toBe(200)
  const activity = {
    id: crypto.randomUUID(),
    opportunity_id: opportunity.id,
    name: "Call",
    channel: "call",
    occurred_at: "2026-01-01T00:00:00Z",
    notes: "Discuss",
    status: "recorded",
    expected_revision: 0,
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
    body: { id: activity.id, deleted_revisions: 1 },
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

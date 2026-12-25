import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"
import { prepareReview } from "@tests/prepare-review"

test("承認済み見積の受注を一度だけ記録し、発注根拠の差替えを拒否する", async () => {
  const { subjectOf, call, fixture } = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization,offering,project",
    [
      "opportunity:read",
      "opportunity:write",
      "opportunity:stage",
      "counterparty:write",
      "organization:read",
      "counterparty:read",
      "offering:write",
      "quotation:read",
      "quotation:write",
      "offering:read",
      "project:write",
      "order:read",
      "order:write",
    ],
    0,
  )
  const party = {
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    expected_revision: 0,
    reason: "Register",
  }
  const product = {
    ...party,
    id: crypto.randomUUID(),
    type: "service",
    name: "Example service",
    code: "SVC",
  }
  const lead = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: party.id,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    expected_revision: 0,
    reason: "Register",
  }
  const path = "commerce/quotations"
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  expect((await call("catalog/offerings", product)).status).toBe(200)
  expect((await call("commerce/opportunities", lead)).status).toBe(200)
  const line = {
    offering_id: product.id,
    offering_revision: 1,
    offering_name: product.name,
    quantity: 2,
    unit_minor: 100,
    discount_minor: 10,
  }
  const draft = {
    id: crypto.randomUUID(),
    name: "Offer",
    opportunity_id: lead.id,
    customer_id: party.id,
    customer_name: party.name,
    customer_revision: 1,
    lines: [line],
    total_minor: 190,
    currency: "JPY",
    terms: "One delivery",
    valid_through: "2099-01-01",
    expected_revision: 0,
    status: "draft",
    reason: "Prepare",
  }

  const { applications, submit, approve } = await prepareReview(fixture, call, "quotation_review")
  expect((await call(path, draft)).status).toBe(200)
  expect((await call(path, { ...draft, status: "submitted", expected_revision: 1 })).status).toBe(
    200,
  )
  const quote: { data: { approval_payload: Record<string, unknown> }[] } = await (
    await call(path + "?id=" + draft.id)
  ).json()
  const payload = quote.data[0]!.approval_payload
  const request = await submit(payload)
  const order = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    quotation_id: draft.id,
    quotation_revision: 2,
    application_number: request.id,
    confirmation_reference: "CONF-1",
    status: "confirmed",
    reason: "Confirmed",
  }
  const config = "quotation_review@1:JPY"
  const save = (body: unknown, key = crypto.randomUUID(), procedure = config) =>
    call("commerce/orders", body, key, undefined, procedure)
  const upper = "0195E2A1-4C3F-7ABC-8DEF-0123456789AB"
  expect((await save({ ...order, id: upper })).status).toBe(400)
  expect((await save(order, upper)).status).toBe(400)
  expect((await call("commerce/orders", order)).status).toBe(503)
  expect((await save(order)).status).toBe(409)
  await approve(request, 1)
  expect((await save(order)).status).toBe(409)
  await approve(request, 2)
  expect((await save(order, undefined, "quotation_review@2:JPY")).status).toBe(409)
  expect((await save(order, undefined, "quotation_review@1:USD")).status).toBe(409)
  const stale = { ...draft, id: crypto.randomUUID() }
  expect((await call(path, stale)).status).toBe(200)
  expect((await call(path, { ...stale, status: "submitted", expected_revision: 1 })).status).toBe(
    200,
  )
  const stalePayload = { ...payload, quotation_id: stale.id }
  const returned = await submit(stalePayload)
  const reject = await call(
    applications + "/" + returned.id + "/reject",
    { decision_target: returned.decision_target, comment: "Revise" },
    undefined,
    undefined,
    undefined,
    fixture.people[1]!,
  )
  expect(reject.status).toBe(200)
  const staleOrder = { ...order, quotation_id: stale.id, application_number: returned.id }
  expect((await save(staleOrder)).status).toBe(409)
  const resubmission = await call(applications + "/" + returned.id + "/resubmit", {
    payload: stalePayload,
  })
  expect(resubmission.status).toBe(200)
  const resubmitted: typeof request = await (await call(applications + "/" + returned.id)).json()
  await approve(resubmitted, 1)
  await approve(resubmitted, 2)
  expect((await call(path, { ...stale, terms: "Different", expected_revision: 2 })).status).toBe(
    200,
  )
  const outdated = await save(staleOrder)
  expect(outdated.status).toBe(409)
  expect(await outdated.text()).toContain("order_quotation_outdated")
  const mismatch = await submit({ ...payload, total_minor: 191 })
  await approve(mismatch, 1)
  await approve(mismatch, 2)
  expect((await save({ ...order, application_number: mismatch.id })).status).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await save(order, key)).json()).toMatchObject({ id: order.id, revision: 1 })
  }
  expect((await save({ ...order, id: crypto.randomUUID() })).status).toBe(409)
  const cancel = { ...order, status: "cancelled", expected_revision: 1, reason: "Withdrawn" }
  expect((await save({ ...cancel, confirmation_reference: "Different" })).status).toBe(409)
  const projects = "work/projects"
  const project = {
    id: crypto.randomUUID(),
    kind: "project",
    expected_revision: 0,
    name: "Delivery",
    customer_id: party.id,
    offering_id: product.id,
    owner_employee_id: fixture.creator.employeeId,
    description: "",
    status: "planned",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    allocation: { order_id: order.id, line_number: 1, quantity: 1 },
    reason: "Deliver",
  }
  const confirmed = await call("commerce/orders?id=" + order.id)
  expect(await confirmed.json()).toMatchObject({
    data: [
      { agreement: { customer_id: party.id, lines: draft.lines, total_minor: draft.total_minor } },
    ],
  })
  expect((await call("commerce/orders", { ...order, agreement: {} })).status).toBe(400)
  const handoff = crypto.randomUUID()
  for (const patch of [
    { allocation: { ...project.allocation, line_number: 2 } },
    { allocation: { ...project.allocation, order_id: crypto.randomUUID() } },
    { offering_id: null },
  ]) {
    const refused = await call(projects, { ...project, ...patch })
    expect(refused.status).toBe(409)
    expect(await refused.text()).toContain(
      "offering_id" in patch ? "project_allocation_local_only" : "order_reference_invalid",
    )
  }
  for (let i = 0; i < 2; i++) {
    expect((await call(projects, project, handoff)).status).toBe(200)
  }
  const candidates = [
    { ...project, id: crypto.randomUUID() },
    { ...project, id: crypto.randomUUID() },
  ]
  const results = await Promise.all(candidates.map((item) => call(projects, item)))
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  const allocated = await save(cancel)
  expect(allocated.status).toBe(409)
  expect(await allocated.text()).toContain("order_allocated")
  expect(
    (await call(projects, { ...project, expected_revision: 1, allocation: undefined })).status,
  ).toBe(409)
  for (const item of [project, candidates[results.findIndex((r) => r.status === 200)]!]) {
    expect(
      (await call(projects, { ...item, status: "cancelled", expected_revision: 1 })).status,
    ).toBe(200)
    expect((await call(projects, { ...item, expected_revision: 2 })).status).toBe(409)
  }
  expect((await save(cancel)).status).toBe(200)
  expect((await call(projects, { ...project, id: crypto.randomUUID() })).status).toBe(409)
  expect((await save(order)).status).toBe(409)
  expect(
    await (await call("commerce/orders?id=" + order.id + "&history=true")).json(),
  ).toMatchObject({
    data: [{ status: "cancelled" }, { status: "confirmed" }],
  })
})

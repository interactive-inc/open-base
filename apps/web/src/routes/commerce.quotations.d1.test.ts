import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

test("見積は提示条件と参照版を固定し、提出時の差替えと失注後の提出を拒否する", async () => {
  const { subjectOf, call, grant } = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization,offering",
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
    ],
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
  const open = await registerOpportunityStage(call)
  const lost = await registerOpportunityStage(call, { outcome: "lost", probability: 0 })
  const lead = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: party.id,
    stage_id: lost.id,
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
  expect((await call(path, draft)).status).toBe(403)
  await grant("offering:read").run()
  // 失注の段階にいる商談には、見積を出せない。
  expect((await call(path, draft)).status).toBe(409)
  const qualified = { ...lead, stage_id: open.id, expected_revision: 1 }
  expect((await call("commerce/opportunities", qualified)).status).toBe(200)
  for (const [invalid, code] of [
    [{ customer_name: "Other" }, "quotation_customer_outdated"],
    [{ customer_revision: 2 }, "quotation_customer_outdated"],
    [{ lines: [{ ...line, offering_name: "Other" }] }, "quotation_offering_outdated"],
    [{ valid_through: "2000-01-01" }, "quotation_expired"],
    [{ status: "submitted" }, "invalid_quotation_transition"],
  ] as const) {
    const refused = await call(path, { ...draft, ...invalid })
    expect(refused.status).toBe(409)
    expect(await refused.text()).toContain(code)
  }
  for (const invalid of [
    { total_minor: 180 },
    { status: "approved" },
    { lines: [{ ...line, quantity: 3, unit_minor: Number.MAX_SAFE_INTEGER }] },
    { lines: [{ ...line, discount_minor: 300 }] },
  ]) {
    expect((await call(path, { ...draft, ...invalid })).status).toBe(400)
  }
  expect((await call(path, draft)).status).toBe(200)
  const submitted = { ...draft, expected_revision: 1, status: "submitted" }
  expect((await call(path, { ...submitted, terms: "Other" })).status).toBe(409)
  const key = crypto.randomUUID()
  expect((await call(path, submitted, key)).status).toBe(200)
  const { id, expected_revision: _revision, reason: _reason, status: _status, ...terms } = submitted
  const response: { data: { approval_payload: { quotation_terms: string } }[] } = await (
    await call(path + "?id=" + draft.id)
  ).json()
  const payload = response.data[0]!.approval_payload
  expect(payload).toMatchObject({ quotation_id: id, quotation_revision: 2 })
  expect(JSON.parse(payload.quotation_terms)).toEqual(terms)

  expect(
    (await call("catalog/offerings", { ...product, name: "Revised", expected_revision: 1 })).status,
  ).toBe(200)
  expect((await call(path, submitted, key)).status).toBe(200)
  expect((await call(path, { ...submitted, reason: "Other" }, key)).status).toBe(409)
  expect((await call(path, { ...draft, expected_revision: 2 })).status).toBe(409)
  const revised = {
    ...draft,
    expected_revision: 2,
    lines: [{ ...line, offering_name: "Revised", offering_revision: 2 }],
  }
  expect((await call(path, revised)).status).toBe(200)
  expect(
    (
      await call("commerce/opportunities", {
        ...qualified,
        expected_revision: 2,
        stage_id: lost.id,
        loss_reason: "Budget",
      })
    ).status,
  ).toBe(200)
  expect((await call(path, { ...revised, status: "submitted", expected_revision: 3 })).status).toBe(
    409,
  )
  expect((await call(path, { ...revised, status: "withdrawn", expected_revision: 3 })).status).toBe(
    200,
  )
  expect((await call(path, { ...revised, expected_revision: 4 })).status).toBe(409)
  expect(await (await call(path + "?id=" + draft.id + "&history=true")).json()).toMatchObject({
    data: [
      { status: "withdrawn" },
      { status: "draft" },
      { status: "submitted", lines: [line] },
      { status: "draft" },
    ],
  })
  // 商談で絞ると、その商談の見積だけを返す。
  expect(await (await call(path + "?opportunity_id=" + lead.id)).json()).toMatchObject({
    data: [{ id: draft.id, revision: 4 }],
  })
  expect(await (await call(path + "?opportunity_id=" + crypto.randomUUID())).json()).toEqual({
    data: [],
    next_offset: null,
  })
  expect((await call(path + "?opportunity_id=other")).status).toBe(400)
})

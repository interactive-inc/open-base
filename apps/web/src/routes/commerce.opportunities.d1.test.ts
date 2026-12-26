import { expect, test } from "vitest"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { signatureOf } from "@open-base/core/commerce/signature/test/signature.test-support"
import { inquiryOf } from "@open-base/core/support/inquiry/test/inquiry.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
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
    "opportunity:stage",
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
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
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

test("顧客の役割は、会社の時間帯で終わりの日が過ぎるまで有効とみなす", async () => {
  const { call, subjectOf } = await employedApiFixture("/", features, [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
    "counterparty:read",
    "counterparty:write",
    "organization:read",
  ])
  const party = {
    id: crypto.randomUUID(),
    name: "Buyer",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: "2099-03-31" }],
    expected_revision: 0,
  }
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const stage = await registerOpportunityStage(call)
  const openAt = async (now: string) => {
    const deal = {
      id: crypto.randomUUID(),
      name: "Example",
      customer_id: party.id,
      stage_id: stage.id,
      close_on: null,
      owner_employee_id: null,
      organization_unit_id: null,
      stakeholders: [],
      expected_revision: 0,
    }
    return (await call(path, deal, undefined, undefined, undefined, undefined, now)).status
  }
  expect(await openAt("2099-03-31T14:59:59.999Z")).toBe(200)
  expect(await openAt("2099-03-31T15:00:00.000Z")).toBe(409)
})

test("商談が始まった日は会社の今日まで受け、日本では朝9時を待たずに、日付が変われば受ける", async () => {
  const { call } = await employedApiFixture("/", features, [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
  ])
  const deal = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    opened_on: "2099-04-01",
    description: "Found at a fair",
    expected_revision: 0,
  }
  const openAt = async (now: string) => {
    const response = await call(path, deal, undefined, undefined, undefined, undefined, now)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  expect(await openAt("2099-03-31T14:59:59.999Z")).toMatchObject({
    status: 409,
    error: "opportunity_opened_in_future",
  })
  expect(await openAt("2099-03-31T15:00:00.000Z")).toMatchObject({ status: 200, revision: 1 })
  expect((await call(path, { ...deal, description: " " })).status).toBe(400)
  expect(await (await call(path)).json()).toMatchObject({
    data: [{ opened_on: "2099-04-01", description: "Found at a fair", status: "active" }],
  })
})

test("取り消した商談は既定の一覧から外れ、新しく指せず、版と前から指す記録を残したまま戻せる", async () => {
  const { call, subjectOf } = await employedApiFixture(
    "/",
    `${features},activity,offering,inquiry,signature`,
    [
      "opportunity:read",
      "opportunity:write",
      "opportunity:stage",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "activity:read",
      "activity:write",
      "offering:read",
      "offering:write",
      "quotation:read",
      "quotation:write",
      "inquiry:read",
      "inquiry:write",
      "signature:read",
      "signature:write",
    ],
  )
  const answer = async (path: string, body: unknown, key?: string) => {
    const response = await call(path, body, key)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  const idsOf = async (query: string) =>
    ((await (await call(`${path}?${query}`)).json()) as { data: { id: string }[] }).data.map(
      (item) => item.id,
    )
  const party = { id: crypto.randomUUID(), name: "Buyer", status: "active", expected_revision: 0 }
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const product = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    type: "service",
    name: "Example service",
    code: "SVC",
    status: "active",
  }
  expect((await call("catalog/offerings", product)).status).toBe(200)
  const deal = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: party.id,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    expected_revision: 0,
  }
  expect(await answer(path, deal)).toMatchObject({ status: 200 })

  const activityOf = () => ({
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
    references: [{ type: "opportunity", id: deal.id }],
    notes: "",
  })
  const quotationOf = () => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Offer",
    opportunity_id: deal.id,
    customer_id: party.id,
    customer_name: party.name,
    customer_revision: 1,
    lines: [
      {
        offering_id: product.id,
        offering_revision: 1,
        offering_name: product.name,
        quantity: 1,
        unit_minor: 100,
        discount_minor: 0,
      },
    ],
    total_minor: 100,
    currency: "JPY",
    terms: "One delivery",
    valid_through: "2099-01-01",
    status: "draft",
    reason: "Prepare",
  })
  const pointed = [
    ["commerce/activities", activityOf, "activity_opportunity_cancelled"],
    ["commerce/quotations", quotationOf, "quotation_opportunity_not_qualified"],
    [
      "commerce/signatures",
      () => signatureOf({ subject: { type: "opportunity", id: deal.id, revision: 1 } }),
      "signature_opportunity_cancelled",
    ],
    [
      "support/inquiries",
      () => inquiryOf({ opportunity_id: deal.id, received_at: "2026-01-01T00:00:00.000Z" }),
      "inquiry_opportunity_cancelled",
    ],
  ] as const
  const before = pointed.map(([target, make]) => [target, make()] as const)
  for (const [target, record] of before) {
    expect(await answer(target, record), target).toMatchObject({ status: 200 })
  }

  const cancelled = { ...deal, status: "cancelled", expected_revision: 1 }
  const attempts = await Promise.all([answer(path, cancelled), answer(path, cancelled)])
  expect(attempts.map((result) => result.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await idsOf("search=Example")).toEqual([])
  expect(await idsOf(`stage_id=${deal.stage_id}`)).toEqual([])
  expect(await idsOf("status=active")).toEqual([])
  expect(await idsOf("status=cancelled")).toEqual([deal.id])
  expect(await idsOf(`id=${deal.id}`)).toEqual([deal.id])
  expect(await idsOf(`id=${deal.id}&history=true`)).toEqual([deal.id, deal.id])
  expect((await call(`${path}?status=lost`)).status).toBe(400)

  for (const [target, make, error] of pointed) {
    expect(await answer(target, make()), target).toMatchObject({ status: 409, error })
  }
  // 前から指す記録は残り、直すのを妨げない。
  const [[activities, activity], [quotations, quotation]] = [before[0]!, before[1]!]
  expect(
    await answer(activities, { ...activity, name: "Renamed", expected_revision: 1 }),
  ).toMatchObject({ status: 200 })
  const submitted = { ...quotation, status: "submitted", expected_revision: 1 }
  expect(await answer(quotations, submitted)).toMatchObject({ status: 409 })

  // 状態を省いた版は取り消したままで、戻すと、また一覧に出て指せる。
  const renamed = { ...deal, name: "Renamed", expected_revision: 2 }
  expect(await answer(path, renamed)).toMatchObject({ status: 200 })
  expect(await idsOf("status=cancelled")).toEqual([deal.id])
  expect(await answer(path, { ...renamed, status: "active", expected_revision: 3 })).toMatchObject({
    status: 200,
  })
  expect(await idsOf("search=Renamed")).toEqual([deal.id])
  expect(await answer(quotations, submitted)).toMatchObject({ status: 200 })
})

test("担当の従業員と部署で商談を絞り、どちらも変えるときだけ今日あるものかを確かめる", async () => {
  const { call, db, fixture, person } = await employedApiFixture("/", features, [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
  ])
  const save = async (body: unknown, now?: string) => {
    const response = await call(path, body, undefined, features, undefined, person, now)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  const idsOf = async (query: string) =>
    ((await (await call(`${path}?${query}`)).json()) as { data: { id: string }[] }).data.map(
      (item) => item.id,
    )
  const owner = fixture.people[0]!.employeeId
  const { organizationUnitId: unit } = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const deal = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: owner,
    organization_unit_id: unit,
    stakeholders: [],
    expected_revision: 0,
  }
  for (const [change, error] of [
    [{ owner_employee_id: "employee:1" }, "opportunity_owner_unavailable"],
    [{ organization_unit_id: "unit:1" }, "opportunity_organization_unavailable"],
  ] as const) {
    expect(await save({ ...deal, ...change })).toMatchObject({ status: 409, error })
  }
  expect((await call(path, { ...deal, owner_employee_id: undefined })).status).toBe(400)
  expect(await save(deal)).toMatchObject({ status: 200, revision: 1 })
  const other = { ...deal, id: crypto.randomUUID(), owner_employee_id: person.employeeId }
  expect(await save({ ...other, organization_unit_id: null })).toMatchObject({ status: 200 })
  expect(await idsOf(`owner_employee_id=${owner}`)).toEqual([deal.id])
  expect(await idsOf(`organization_unit_id=${unit}`)).toEqual([deal.id])
  expect(await idsOf(`owner_employee_id=${person.employeeId}`)).toEqual([other.id])
  expect(
    await idsOf(`owner_employee_id=${person.employeeId}&organization_unit_id=${unit}`),
  ).toEqual([])

  // 担当の雇用が終わった後も、担当を替えない版は足せる。新しく担当にはできない。
  const found = await new RevisionFixture({ database: db }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employment"],
    employmentEmployeeIds: [owner],
  })
  const employment = found.ok ? found.resources[0]! : expect.fail()
  const dayAfter = (days: number) => new Date(fixture.at.getTime() + days * 86400000).toISOString()
  await fixture.write([
    {
      ...employment,
      revision: employment.revision + 1,
      effectiveTo: CalendarDateValue.restore(dayAfter(10).slice(0, 10)),
    },
  ])
  const renamed = { ...deal, name: "Renamed", expected_revision: 1 }
  expect(await save(renamed, dayAfter(20))).toMatchObject({ status: 200, revision: 2 })
  expect(
    await save({ ...other, owner_employee_id: owner, expected_revision: 1 }, dayAfter(20)),
  ).toMatchObject({ status: 409, error: "opportunity_owner_unavailable" })

  // 同じ版を同時に直した二つは、片方だけが残る。
  const next = { ...renamed, owner_employee_id: person.employeeId, expected_revision: 2 }
  const attempts = await Promise.all([save(next), save({ ...next, name: "Raced" })])
  expect(attempts.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await idsOf(`owner_employee_id=${owner}`)).toEqual([])
})

test("関係者は人物の台帳を読める人だけが入れ、関係者になった人物は、外した後も商談を消すまで消せない", async () => {
  const { call, grant } = await employedApiFixture("/", `${features},person`, [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
    "person:write",
  ])
  const answer = async (body: unknown, enabled?: string) => {
    const response = await call(path, body, undefined, enabled)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  const people = [crypto.randomUUID(), crypto.randomUUID()]
  const stakeholders = [
    { person_id: people[0], role: "Decision maker" },
    { person_id: people[1], role: null },
  ]
  // 取引先が決まる前の商談にも、関係者を入れられる。
  const deal = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders,
    expected_revision: 0,
  }
  const forbidden = { status: 403, error: "person_reference_forbidden" }
  expect(await answer(deal)).toMatchObject(forbidden)
  await grant("person:read").run()
  expect(await answer(deal, features)).toMatchObject(forbidden)
  expect(await answer(deal)).toMatchObject({
    status: 409,
    error: "opportunity_stakeholder_unavailable",
  })
  for (const id of people) {
    const record = { id, expected_revision: 0, name: "Example", kana: null, status: "active" }
    expect((await call("external/people", record)).status).toBe(200)
  }
  for (const wrong of [undefined, [...stakeholders, stakeholders[0]]]) {
    expect((await call(path, { ...deal, stakeholders: wrong })).status).toBe(400)
  }
  expect(await answer(deal)).toMatchObject({ status: 200, revision: 1 })
  const search = async (word: string) => (await call(`${path}?search=${word}`)).json()
  expect(await search(people[1]!)).toMatchObject({ data: [{ id: deal.id, stakeholders }] })
  expect(await search(crypto.randomUUID())).toMatchObject({ data: [] })
  expect(await answer({ ...deal, stakeholders: [], expected_revision: 1 })).toMatchObject({
    status: 200,
  })
  const remove = (id: string) => deleteRecord(call, `external/people/${id}`, 1)
  for (const id of people) {
    expect(await remove(id)).toMatchObject({ status: 409, error: "person_referenced" })
  }
  expect((await deleteRecord(call, `${path}/${deal.id}`, 2)).status).toBe(200)
  for (const id of people) {
    expect((await remove(id)).status).toBe(200)
  }
})

test("リードとキャンペーンは書いた版でだけ権限と記録を確かめ、商談の最新の版が指す間は消せない", async () => {
  const sources = "opportunity,lead,campaign"
  const { call, grant } = await employedApiFixture("/", sources, [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
    "lead:write",
    "campaign:write",
  ])
  const answer = async (body: unknown, key?: string, enabled?: string) => {
    const response = await call(path, body, key, enabled)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  const deal = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: null,
    stage_id: (await registerOpportunityStage(call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    expected_revision: 0,
  }
  const leads = [leadOf(), leadOf()] as const
  const campaigns = [campaignOf(), campaignOf()] as const
  const pointed = { ...deal, lead_id: leads[0].id, campaign_id: campaigns[0].id }
  for (const [field, feature] of [
    ["lead_id", "lead"],
    ["campaign_id", "campaign"],
  ] as const) {
    const pointing = { ...deal, [field]: pointed[field] }
    const forbidden = { status: 403, error: `${feature}_reference_forbidden` }
    expect(await answer(pointing)).toMatchObject(forbidden)
    await grant(`${feature}:read`).run()
    expect(await answer(pointing, undefined, "opportunity")).toMatchObject(forbidden)
    expect(await answer(pointing)).toMatchObject({
      status: 409,
      error: `opportunity_${feature}_unavailable`,
    })
  }
  for (const lead of leads) {
    expect((await call("marketing/leads", lead)).status).toBe(200)
  }
  for (const campaign of campaigns) {
    expect((await call("marketing/campaigns", campaign)).status).toBe(200)
  }
  expect((await call(path, { ...pointed, lead_id: "not-a-uuid" })).status).toBe(400)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await answer(pointed, key)).toMatchObject({ status: 200, revision: 1 })
  }
  // 省いた版は、リードとキャンペーンを読めない人でも足せて、同じものを引き継ぐ。
  expect(
    await answer({ ...deal, name: "Renamed", expected_revision: 1 }, undefined, "opportunity"),
  ).toMatchObject({ status: 200, revision: 2 })
  const search = async (query: string) =>
    ((await (await call(`${path}?${query}`)).json()) as { data: Record<string, unknown>[] }).data
  for (const query of [`lead_id=${leads[0].id}`, `campaign_id=${campaigns[0].id}`]) {
    expect(await search(query)).toMatchObject([
      { id: deal.id, name: "Renamed", lead_id: leads[0].id, campaign_id: campaigns[0].id },
    ])
  }
  expect(await search(`lead_id=${leads[1].id}`)).toEqual([])

  const removeLead = (id: string) => deleteRecord(call, `marketing/leads/${id}`, 1)
  const removeCampaign = (id: string) => deleteRecord(call, `marketing/campaigns/${id}`, 1)
  expect(await removeLead(leads[0].id)).toMatchObject({ status: 409, error: "lead_referenced" })
  expect(await removeCampaign(campaigns[0].id)).toMatchObject({
    status: 409,
    error: "campaign_referenced",
  })

  // 指し直すか外した後は、前の版に残った識別子に妨げられずに消せる。
  const moved = { ...deal, lead_id: leads[1].id, campaign_id: null, expected_revision: 2 }
  const attempts = await Promise.all([answer(moved), answer({ ...moved, name: "Raced" })])
  expect(attempts.map((result) => result.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect((await removeLead(leads[0].id)).status).toBe(200)
  expect((await removeCampaign(campaigns[0].id)).status).toBe(200)
  expect(await removeLead(leads[1].id)).toMatchObject({ status: 409, error: "lead_referenced" })
  expect((await deleteRecord(call, `${path}/${deal.id}`, 3)).status).toBe(200)
  expect((await removeLead(leads[1].id)).status).toBe(200)
})

test("段階は会社が並べ、使う段階を替えても今いる商談は残り、商談が指す段階は消せない", async () => {
  const { call, db } = await employedApiFixture("/", features, [
    "opportunity:read",
    "opportunity:write",
    "opportunity:stage",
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
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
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

test("段階を決めるには専用の権限が要り、商談を直す権限だけでは段階を変えられない", async () => {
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
  // 段階の名前と確度は会社の全ての商談の表示と見込みを変えるので、商談を直す人の全てには許さない。
  await grant("opportunity:write").run()
  expect((await call(stages, stage)).status).toBe(403)
  expect((await deleteRecord(call, `${stages}/${stage.id}`, 1)).status).toBe(403)
  await grant("opportunity:stage").run()
  expect((await call(stages, stage, "not-a-uuid")).status).toBe(400)
  expect((await call(stages, stage)).status).toBe(200)
  expect((await deleteRecord(call, `${stages}/${stage.id}`, 1)).status).toBe(200)
})

test("商談、活動、取引先は理由を省いて書けて消せ、指す記録が残る間と古い版では断る", async () => {
  const { subjectOf, call, db } = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization",
    [
      "opportunity:read",
      "opportunity:write",
      "opportunity:stage",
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
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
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

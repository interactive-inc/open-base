import { deleteRecord } from "@tests/delete-record"
import { RecordOrder } from "@open-base/core/commerce/order/application/record-order"
import { OrderRepository } from "@open-base/core/commerce/order/infrastructure/repositories/order.repository"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"
import { prepareReview } from "@tests/prepare-review"

test("承認済み見積の受注を一度だけ記録し、発注根拠の差替えを拒否する", async () => {
  const { subjectOf, call, fixture, db, grant } = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization,offering,project,contract",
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
  const contractId = crypto.randomUUID()
  const order = {
    contract: { id: contractId, revision: 1 },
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
  expect((await save(order)).status).toBe(403)
  await grant("contract:read").run()
  await grant("contract:write").run()
  const agreement = {
    id: contractId,
    expected_revision: 0,
    name: "Maintenance",
    reference: "C-001",
    counterparty_id: party.id,
    counterparty_revision: 1,
    counterparty_name: party.name,
    counterparty_role: "customer",
    owner_employee_id: null,
    kind: "quasi_mandate",
    consumer: false,
    formation: "electronic",
    concluded_on: "2026-03-20",
    starts_on: "2026-04-01",
    ends_on: "2030-03-31",
    renewal: { type: "automatic", term_months: 12, notice_days: 30 },
    termination_notice_days: 60,
    pricing: { method: "recurring", currency: "JPY", amount_minor: 50000, interval: "monthly" },
    pricing_note: null,
    obligations: [],
    terms: "Maintenance",
    documents: [],
    status: "active",
    termination: null,
    change: { type: "concluded" },
    reason: "Signed",
  }
  const contracted = await call("commerce/contracts", agreement)
  expect(contracted.status, await contracted.clone().text()).toBe(200)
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
  // 見積の承認の後に商談を取り消したら受注にできず、戻せば同じ見積と承認で受注にできる。
  const withdrawn = { ...lead, status: "cancelled", expected_revision: 1 }
  expect((await call("commerce/opportunities", withdrawn)).status).toBe(200)
  const unqualified = await save(order)
  expect(unqualified.status).toBe(409)
  expect(await unqualified.text()).toContain("order_quotation_outdated")
  const restored = { ...lead, status: "active", expected_revision: 2 }
  expect((await call("commerce/opportunities", restored)).status).toBe(200)
  const wrong = await save({ ...order, contract: { id: contractId, revision: 2 } })
  expect(await wrong.text()).toContain("order_contract_unavailable")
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
    work_items: [],
    allocation: { order_id: order.id, line_number: 1, quantity: 1 },
    reason: "Deliver",
  }
  const confirmed = await call("commerce/orders?id=" + order.id)
  expect(await confirmed.clone().json()).toMatchObject({ data: [{ contract: order.contract }] })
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
  // 割り当てた案件の商談は受注から分かるので、同じ商談でも書かせない。
  const linked = await call(projects, { ...project, opportunity_id: draft.opportunity_id })
  expect(linked.status).toBe(409)
  expect(await linked.text()).toContain("project_opportunity_set_by_order")
  fixture.context.env.DB = interruptLocalD1(
    db,
    /insert into "order_catalog_revisions"/i,
    async () => {
      expect((await call(projects, project, handoff)).status).toBe(200)
    },
  )
  const raced = await save(cancel)
  fixture.context.env.DB = db
  expect(raced.status).toBe(409)
  expect(await raced.text()).toContain("order_allocated")

  // 入口で再実行しなくても、割当の有無を読んだ直後に競合した理由が分かる。
  const context = withRevisionAccess(createContext(db), {
    accountId: fixture.creator.accountId,
    guards: [],
    requestId: crypto.randomUUID(),
    now: new Date(),
    disclose: async () => {},
    audit: () => [],
  })
  const direct = await new RecordOrder(context, {
    orderRepository: new OrderRepository(context),
  }).execute({
    ...cancel,
    expected_revision: 1,
    status: "cancelled",
    key: crypto.randomUUID(),
    procedure: config,
    submission: null,
    isApprovalWaivedAtListPrice: false,
    isAllocated: false,
    quotation: null,
    isQuotationCurrent: false,
  })
  expect(direct).toMatchObject({ code: "order_allocated" })

  expect((await call(projects, project, handoff)).status).toBe(200)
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
  const cancellationKey = crypto.randomUUID()
  fixture.context.env.DB = interruptLocalD1(db, /insert into "project_revisions"/i, async () => {
    expect((await save(cancel, cancellationKey)).status).toBe(200)
  })
  const late = { ...project, id: crypto.randomUUID() }
  const refused = await call(projects, late)
  fixture.context.env.DB = db
  expect(refused.status).toBe(409)
  expect(await refused.text()).toContain("order_reference_invalid")
  expect(
    await db.prepare("SELECT id FROM project_records WHERE id=?").bind(late.id).first(),
  ).toBeNull()
  expect(await (await call(projects, project, handoff)).json()).toMatchObject({
    id: project.id,
    revision: 1,
  })
  expect(await (await save(cancel, cancellationKey)).json()).toMatchObject({
    id: order.id,
    revision: 2,
  })
  expect(await (await save(order, key)).json()).toMatchObject({ id: order.id, revision: 1 })
  expect((await call(projects, { ...project, id: crypto.randomUUID() })).status).toBe(409)
  expect((await save(order)).status).toBe(409)
  expect(
    await (await call("commerce/orders?id=" + order.id + "&history=true")).json(),
  ).toMatchObject({
    data: [{ status: "cancelled" }, { status: "confirmed" }],
  })
})

/** 受注の前までの登録に使う権限。 */
const permissions = [
  "opportunity:read",
  "opportunity:write",
  "opportunity:stage",
  "counterparty:read",
  "counterparty:write",
  "organization:read",
  "offering:read",
  "offering:write",
  "person:read",
  "person:write",
  "quotation:read",
  "quotation:write",
  "order:read",
  "order:write",
]

const reviewed = "quotation_review@1:JPY"

/** 取引先、商品、商談を一つずつ登録し、それぞれの内容と、版を足す関数を返す。`settings` は呼び出しのたびに読む。 */
async function prepareSale(settings: { ORDER_APPROVAL_WAIVED_AT_LIST_PRICE?: string } = {}) {
  const api = await employedApiFixture(
    "/",
    "opportunity,activity,quotation,order,counterparty,organization,offering,person,contract",
    permissions,
    0,
    settings,
  )
  const save = async (path: string, body: unknown) => {
    const response = await api.call(path, body)
    expect(response.status, `${path} ${await response.clone().text()}`).toBe(200)
  }
  const stages = {
    open: await registerOpportunityStage(api.call),
    lost: await registerOpportunityStage(api.call, { outcome: "lost", probability: 0 }),
  }
  const party = await api.subjectOf({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Buyer",
    status: "active",
  })
  const product = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example service",
    code: "SVC",
    type: "service",
    status: "active",
  }
  const deal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example",
    customer_id: party.id,
    stage_id: stages.open.id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
  }
  await save("external/counterparties", party)
  await save("catalog/offerings", product)
  await save("commerce/opportunities", deal)
  const review = await prepareReview(api.fixture, api.call, "quotation_review")
  const quotation = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Offer",
    opportunity_id: deal.id,
    customer_id: party.id,
    customer_revision: 1,
    customer_name: party.name,
    currency: "JPY",
    valid_through: "2099-01-01",
    lines: [
      {
        offering_id: product.id,
        offering_revision: 1,
        offering_name: product.name,
        quantity: 2,
        unit_minor: 100,
        discount_minor: 10,
      },
    ],
    total_minor: 190,
    terms: "One delivery",
    status: "draft",
    reason: "Prepare",
  }
  const orderOf = (quotationId: string, applicationNumber: number | null) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    quotation_id: quotationId,
    quotation_revision: 2,
    application_number: applicationNumber,
    confirmation_reference: "CONF-1",
    status: "confirmed",
    reason: "Confirmed",
  })
  const take = (order: ReturnType<typeof orderOf>) =>
    api.call("commerce/orders", order, undefined, undefined, reviewed)

  return { ...api, save, stages, party, product, deal, review, quotation, orderOf, take }
}

type Sale = Awaited<ReturnType<typeof prepareSale>>

/** 見積を下書きして提出する。 */
async function submitQuotation(sale: Sale, quotation: Sale["quotation"]) {
  await sale.save("commerce/quotations", quotation)
  await sale.save("commerce/quotations", {
    ...quotation,
    expected_revision: 1,
    status: "submitted",
  })
}

/** 見積を下書きして提出し、承認を受けて、申請番号を返す。 */
async function approveQuotation(sale: Sale, quotation: Sale["quotation"]) {
  await submitQuotation(sale, quotation)
  const listed: { data: { approval_payload: Record<string, unknown> }[] } = await (
    await sale.call(`commerce/quotations?id=${quotation.id}`)
  ).json()
  const application = await sale.review.submit(listed.data[0]!.approval_payload)
  await sale.review.approve(application, 1)
  await sale.review.approve(application, 2)

  return application.id
}

test("商談と確定受注との差を見つけ、金額を訂正し、取消後は受注を合計から外す", async () => {
  const sale = await prepareSale()
  const quotation = {
    ...sale.quotation,
    lines: [{ ...sale.quotation.lines[0]!, quantity: 1, unit_minor: 800000, discount_minor: 0 }],
    total_minor: 800000,
  }
  const url = "commerce/opportunities?id=" + sale.deal.id + "&reconcile=orders"
  const read = async () => (await sale.call(url)).json()
  await sale.save("commerce/opportunities", {
    ...sale.deal,
    amount_yen: 1000000,
    expected_revision: 1,
  })
  const order = sale.orderOf(quotation.id, await approveQuotation(sale, quotation))
  expect((await sale.take(order)).status).toBe(200)
  expect(await read()).toMatchObject({
    data: [
      {
        revision: 2,
        order_review: {
          status: "review",
          difference_yen: 200000,
          ordered_yen: 800000,
          orders: [{ id: order.id, revision: 1 }],
        },
      },
    ],
  })
  expect(
    (await sale.call(url, undefined, undefined, "opportunity,activity,counterparty,organization"))
      .status,
  ).toBe(403)
  expect((await sale.call(url + "&history=true")).status).toBe(400)
  await sale.save("commerce/opportunities", {
    ...sale.deal,
    amount_yen: 800000,
    expected_revision: 2,
    reason: "Confirmed amount",
  })
  expect(await read()).toMatchObject({
    data: [{ revision: 3, order_review: { status: "matched", difference_yen: 0 } }],
  })
  expect(
    (await sale.take({ ...order, status: "cancelled", expected_revision: 1, reason: "Withdrawn" }))
      .status,
  ).toBe(200)
  expect(await read()).toMatchObject({
    data: [
      {
        order_review: {
          status: "review",
          ordered_yen: 0,
          orders: [{ id: order.id, status: "cancelled", revision: 2 }],
        },
      },
    ],
  })
})

test("商品と特約を改定し打合せを削除した後も、提出見積と受注から提示条件と合意の根拠を復元できる", async () => {
  const sale = await prepareSale()
  await sale.grant("activity:read").run()
  await sale.grant("activity:write").run()
  const terms =
    "Delivery in two weeks. Terms v2 announced 2026-01-01 effective 2026-02-01. Returns v1 within 14 days."
  const activity = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Terms",
    channel: "meeting",
    status: "done",
    outcome: null,
    owner_employee_id: null,
    activity_on: "2026-03-01",
    starts_at: null,
    ends_at: null,
    location: null,
    references: [{ type: "opportunity", id: sale.deal.id }],
    notes: terms,
  }
  await sale.save("commerce/activities", activity)
  await sale.save("catalog/offerings", {
    ...sale.product,
    expected_revision: 1,
    description: terms,
  })
  const quotation = {
    ...sale.quotation,
    terms: activity.notes,
    lines: [{ ...sale.quotation.lines[0]!, offering_revision: 2 }],
  }
  const order = sale.orderOf(quotation.id, await approveQuotation(sale, quotation))
  expect((await sale.take(order)).status).toBe(200)
  await sale.save("catalog/offerings", {
    ...sale.product,
    name: "Changed",
    expected_revision: 2,
    description: "Returns v2 within 30 days.",
  })
  expect((await deleteRecord(sale.call, "commerce/activities/" + activity.id, 1)).status).toBe(200)
  const agreement = { terms, lines: [{ offering_name: sale.product.name, offering_revision: 2 }] }
  expect(await (await sale.call("commerce/quotations?id=" + quotation.id)).json()).toMatchObject({
    data: [{ revision: 2, ...agreement }],
  })
  expect(await (await sale.call("commerce/orders?id=" + order.id)).json()).toMatchObject({
    data: [
      { quotation_revision: 2, agreement, confirmation_reference: order.confirmation_reference },
    ],
  })
})

test("価格や取引先の情報を後で直しても、出した見積から受注でき、やめた商品と取引先と失注した商談は断る", async () => {
  const sale = await prepareSale()
  const order = sale.orderOf(sale.quotation.id, await approveQuotation(sale, sale.quotation))
  const price = { currency: "JPY", amount_minor: 150, starts_on: "2020-01-01", ends_on: null }
  const product = {
    ...sale.product,
    name: "Renamed service",
    plans: [{ id: crypto.randomUUID(), name: "Standard", prices: [price] }],
  }
  const party = { ...sale.party, name: "Renamed buyer" }
  await sale.save("catalog/offerings", { ...product, expected_revision: 1 })
  await sale.save("external/counterparties", { ...party, expected_revision: 1 })
  // 受注を断る変更と、元に戻す変更を、一つずつ続けて足す。
  for (const [path, refused, restored] of [
    [
      "catalog/offerings",
      { ...product, expected_revision: 2, status: "inactive" },
      { ...product, expected_revision: 3 },
    ],
    [
      "catalog/offerings",
      { ...product, expected_revision: 4, available_through: "2020-01-01" },
      { ...product, expected_revision: 5 },
    ],
    [
      "external/counterparties",
      { ...party, expected_revision: 2, status: "inactive" },
      { ...party, expected_revision: 3 },
    ],
    [
      "commerce/opportunities",
      { ...sale.deal, expected_revision: 1, stage_id: sale.stages.lost.id },
      { ...sale.deal, expected_revision: 2 },
    ],
  ] as const) {
    await sale.save(path, refused)
    const response = await sale.take(order)
    expect(response.status).toBe(409)
    expect(await response.text()).toContain("order_quotation_outdated")
    await sale.save(path, restored)
  }
  expect((await sale.take(order)).status).toBe(200)
  // 合意した条件は、見積を出したときの名前、版、単価のまま残る。
  expect(await (await sale.call(`commerce/orders?id=${order.id}`)).json()).toMatchObject({
    data: [
      { agreement: { customer_name: "Buyer", customer_revision: 1, lines: sale.quotation.lines } },
    ],
  })
})

test("番号、見積日、契約の期間、価格表の単価、値引きの理由、宛先は合意した条件に残り、価格表をやめた後も受注して取り消せる", async () => {
  const sale = await prepareSale()
  const priceList = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Wholesale",
    status: "active",
  }
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
  }
  const price = {
    currency: "JPY",
    price_list_id: priceList.id,
    amount_minor: 100,
    starts_on: "2020-01-01",
    ends_on: null,
  }
  const plan = { id: crypto.randomUUID(), name: "Standard", prices: [price] }
  await sale.save("catalog/price-lists", priceList)
  await sale.save("external/people", person)
  await sale.save("catalog/offerings", { ...sale.product, expected_revision: 1, plans: [plan] })
  const terms = {
    number: "Q-001",
    recipient_person_id: person.id,
    price_list_id: priceList.id,
    issued_on: "2020-01-01",
    term_months: 12,
    discount_reason: "Annual contract",
    lines: [
      {
        ...sale.quotation.lines[0]!,
        offering_revision: 2,
        plan_id: plan.id,
        list_unit_minor: 100,
        unit_minor: 90,
      },
    ],
    total_minor: 170,
  }
  const quotation = { ...sale.quotation, ...terms }
  const order = sale.orderOf(quotation.id, await approveQuotation(sale, quotation))
  await sale.save("catalog/offerings", {
    ...sale.product,
    expected_revision: 2,
    plans: [{ ...plan, prices: [{ ...price, amount_minor: 200 }] }],
  })
  await sale.save("catalog/price-lists", {
    ...priceList,
    expected_revision: 1,
    status: "inactive",
  })
  expect((await sale.take(order)).status).toBe(200)
  const cancelled = { ...order, expected_revision: 1, status: "cancelled", reason: "Withdrawn" }
  expect((await sale.take(cancelled)).status).toBe(200)
  expect(
    await (await sale.call(`commerce/orders?id=${order.id}&history=true`)).json(),
  ).toMatchObject({
    data: [
      { status: "cancelled", agreement: terms },
      { status: "confirmed", agreement: terms },
    ],
  })
})

test("省ける項目が無かったころに提出し、承認を待つ見積からも、受注して取り消せる", async () => {
  const sale = await prepareSale()
  const id = "00000000-0000-4000-8000-000000000001"
  const terms = `{"name":"Offer","opportunity_id":"${sale.deal.id}","customer_id":"${sale.party.id}","customer_revision":1,"customer_name":"Buyer","currency":"JPY","valid_through":"2099-01-01","lines":[{"offering_id":"${sale.product.id}","offering_revision":1,"offering_name":"Example service","quantity":2,"unit_minor":100,"discount_minor":10}],"total_minor":190,"terms":"One delivery"}`
  // 前の版の保存が書いた文字列を、そのまま表に置く。
  await sale.db.batch(
    ["draft", "submitted"].map((status, index) =>
      sale.db
        .prepare(
          "INSERT INTO quotation_catalog_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
        )
        .bind(
          id,
          index + 1,
          sale.person.accountId,
          crypto.randomUUID(),
          crypto.randomUUID(),
          "2020-01-01T00:00:00.000Z",
          `{"id":"${id}","expected_revision":${index},${terms.slice(1, -1)},"status":"${status}","reason":"Prepare"}`,
        ),
    ),
  )
  const payload = {
    quotation_id: id,
    quotation_revision: 2,
    quotation_terms: terms,
    currency: "JPY",
    total_minor: 190,
  }
  const listed: { data: { approval_payload: unknown }[] } = await (
    await sale.call(`commerce/quotations?id=${id}`)
  ).json()
  expect(listed.data[0]!.approval_payload).toEqual(payload)
  const application = await sale.review.submit(payload)
  await sale.review.approve(application, 1)
  await sale.review.approve(application, 2)
  const order = sale.orderOf(id, application.id)
  expect((await sale.take(order)).status).toBe(200)
  const cancelled = { ...order, expected_revision: 1, status: "cancelled", reason: "Withdrawn" }
  expect((await sale.take(cancelled)).status).toBe(200)
  const saved = await sale.db
    .prepare(
      "SELECT json_extract(snapshot_json, '$.agreement') AS agreement FROM order_catalog_revisions WHERE record_id = ? ORDER BY revision",
    )
    .bind(order.id)
    .all()
  expect(saved.results).toEqual([{ agreement: terms }, { agreement: terms }])
})

/** 商品に定価100のプランを足し、明細がそのプランの定価を写した見積を、明細の一部だけを変えて作る関数を返す。 */
async function preparePricedQuotation(sale: Sale) {
  const plan = {
    id: crypto.randomUUID(),
    name: "Standard",
    prices: [{ currency: "JPY", amount_minor: 100, starts_on: "2020-01-01", ends_on: null }],
  }
  await sale.save("catalog/offerings", { ...sale.product, expected_revision: 1, plans: [plan] })
  return (...patches: object[]) => {
    const lines = patches.map((patch) => ({
      ...sale.quotation.lines[0]!,
      offering_revision: 2,
      plan_id: plan.id,
      list_unit_minor: 100,
      discount_minor: 0,
      ...patch,
    }))
    return {
      ...sale.quotation,
      id: crypto.randomUUID(),
      lines,
      total_minor: lines.reduce(
        (sum, line) => sum + line.quantity * line.unit_minor - line.discount_minor,
        0,
      ),
    }
  }
}

test("承認を省く設定があるときだけ、値引きも単価の引き下げも無い見積を申請番号なしで受注し、設定を戻した後も取り消せる", async () => {
  const settings: { ORDER_APPROVAL_WAIVED_AT_LIST_PRICE?: string } = {}
  const sale = await prepareSale(settings)
  const quote = await preparePricedQuotation(sale)
  // 承認の手続きの設定が無くても、承認を省く受注は確定できる。
  const take = (order: ReturnType<Sale["orderOf"]>, key?: string) =>
    sale.call("commerce/orders", order, key)
  const expectRefusal = async (response: Response, status: number, code: string) => {
    expect(response.status).toBe(status)
    expect(await response.text()).toContain(code)
  }
  const quotation = quote({}, { unit_minor: 120 })
  await submitQuotation(sale, quotation)
  const order = sale.orderOf(quotation.id, null)

  await expectRefusal(await take(order), 409, "order_approval_required")
  settings.ORDER_APPROVAL_WAIVED_AT_LIST_PRICE = "false"
  await expectRefusal(await take(order), 409, "order_approval_required")
  settings.ORDER_APPROVAL_WAIVED_AT_LIST_PRICE = "yes"
  await expectRefusal(await take(order), 503, "order_approval_waiver_setting_invalid")
  settings.ORDER_APPROVAL_WAIVED_AT_LIST_PRICE = "true"

  for (const patch of [{ discount_minor: 1 }, { unit_minor: 99 }, { list_unit_minor: undefined }]) {
    const lowered = quote({}, patch)
    await submitQuotation(sale, lowered)
    await expectRefusal(await take(sale.orderOf(lowered.id, null)), 409, "order_approval_required")
  }
  // 申請番号を書いた受注は、単価を下げていない見積でも承認を確かめる。
  await expectRefusal(await take(sale.orderOf(quotation.id, 1)), 503, "order_approval_unavailable")
  await expectRefusal(await sale.take(sale.orderOf(quotation.id, 1)), 409, "order_approval_invalid")
  // 提出していない見積は、承認を省いても受注できない。
  const draft = quote({})
  await sale.save("commerce/quotations", draft)
  await expectRefusal(await take(sale.orderOf(draft.id, null)), 409, "order_approval_invalid")

  // 承認を省いても、受注の権限は要る。
  expect(
    (
      await sale.call(
        "commerce/orders",
        order,
        undefined,
        undefined,
        undefined,
        sale.fixture.people[1]!,
      )
    ).status,
  ).toBe(403)
  const key = crypto.randomUUID()
  expect((await take(order, key)).status).toBe(200)
  expect(await (await take(order, key)).json()).toEqual({ id: order.id, revision: 1 })
  await expectRefusal(await take({ ...order, reason: "Other" }, key), 409, "idempotency_key_reused")
  // 申請番号の無い受注は何件でも確定できるが、同じ見積からは、同時に確定しても一つだけ受注になる。
  const next = quote({})
  await submitQuotation(sale, next)
  const rivals = await Promise.all(
    [sale.orderOf(next.id, null), sale.orderOf(next.id, null)].map((rival) => take(rival)),
  )
  expect(rivals.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])

  // 承認を省いた根拠は、合意した条件の単価と値引きに残る。
  delete settings.ORDER_APPROVAL_WAIVED_AT_LIST_PRICE
  const cancelled = { ...order, expected_revision: 1, status: "cancelled", reason: "Withdrawn" }
  await expectRefusal(await take({ ...cancelled, application_number: 1 }), 409, "invalid_order")
  expect((await take(cancelled)).status).toBe(200)
  const waived = { application_number: null, agreement: { lines: quotation.lines } }
  expect(
    await (await sale.call(`commerce/orders?id=${order.id}&history=true`)).json(),
  ).toMatchObject({
    data: [
      { status: "cancelled", ...waived },
      { status: "confirmed", ...waived },
    ],
  })
})

test("見積は、会社の時間帯で期限の日の終わりまで受注できる", async () => {
  const sale = await prepareSale({ ORDER_APPROVAL_WAIVED_AT_LIST_PRICE: "true" })
  const quotation = { ...(await preparePricedQuotation(sale))({}), valid_through: "2099-03-31" }
  await submitQuotation(sale, quotation)
  const order = sale.orderOf(quotation.id, null)
  const takeAt = (now: string) =>
    sale.call("commerce/orders", order, undefined, undefined, undefined, undefined, now)
  const expired = await takeAt("2099-03-31T15:00:00.000Z")
  expect(expired.status).toBe(409)
  expect(await expired.text()).toContain("order_quotation_outdated")
  expect((await takeAt("2099-03-31T14:59:59.999Z")).status).toBe(200)
})

test("承認を省く設定があっても、値引きのある見積は承認を受けて受注する", async () => {
  const sale = await prepareSale({ ORDER_APPROVAL_WAIVED_AT_LIST_PRICE: "true" })
  const quotation = (await preparePricedQuotation(sale))({ discount_minor: 10 })
  const order = sale.orderOf(quotation.id, await approveQuotation(sale, quotation))
  expect((await sale.take({ ...order, application_number: null })).status).toBe(409)
  expect((await sale.take(order)).status).toBe(200)
  expect(await (await sale.call(`commerce/orders?id=${order.id}`)).json()).toMatchObject({
    data: [{ application_number: order.application_number }],
  })
})

test("100万円の上限に60万円の受注を二つ同時に確定せず、契約版をまたいで取消後に再判定する", async () => {
  const sale = await prepareSale()
  await sale.db.batch(["contract:read", "contract:write"].map(sale.grant))
  const contract = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Supply",
    reference: null,
    counterparty_id: sale.party.id,
    counterparty_revision: 1,
    counterparty_name: sale.party.name,
    counterparty_role: "customer",
    owner_employee_id: null,
    kind: "sale",
    consumer: false,
    formation: "electronic",
    concluded_on: "2026-03-20",
    starts_on: "2026-04-01",
    ends_on: "2099-03-31",
    renewal: { type: "none" },
    termination_notice_days: null,
    pricing: { method: "fixed", currency: "JPY", amount_minor: 1000000, limit_orders: true },
    pricing_note: null,
    obligations: [],
    terms: "Maximum",
    documents: [],
    status: "active",
    termination: null,
    change: { type: "concluded" },
    reason: "Signed",
  }
  await sale.save("commerce/contracts", contract)
  const prepare = async () => {
    const quotation = {
      ...sale.quotation,
      id: crypto.randomUUID(),
      lines: [{ ...sale.quotation.lines[0]!, unit_minor: 300000, discount_minor: 0 }],
      total_minor: 600000,
    }
    const approved = await approveQuotation(sale, quotation)
    return { ...sale.orderOf(quotation.id, approved), contract: { id: contract.id, revision: 1 } }
  }
  const orders = [await prepare(), await prepare()]
  const attempts = await Promise.all(orders.map(sale.take))
  expect(attempts.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  const winner = attempts.findIndex((response) => response.status === 200)
  expect(await attempts[1 - winner]!.text()).toContain("order_contract_limit")
  await sale.save("commerce/contracts", {
    ...contract,
    pricing: { method: "fixed", currency: "JPY", amount_minor: 1000000 },
    expected_revision: 1,
    name: "Supply revised",
    change: { type: "corrected" },
  })
  const second = { ...orders[1 - winner]!, contract: { id: contract.id, revision: 2 } }
  const retry = await sale.take(second)
  expect(retry.status).toBe(409)
  expect(await retry.text()).toContain("order_contract_limit")
  expect(
    (await sale.take({ ...orders[winner]!, expected_revision: 1, status: "cancelled" })).status,
  ).toBe(200)
  expect((await sale.take(second)).status).toBe(200)
  const history = await sale.call("commerce/orders?contract_id=" + contract.id)
  expect(
    ((await history.json()) as { data: { status: string }[] }).data.map((row) => row.status).sort(),
  ).toEqual(["cancelled", "confirmed"])
})

test("再提示の旧版と新版を見積日・顧客・金額から復元し、新しい版だけを受注する", async () => {
  const sale = await prepareSale()
  const first = { ...sale.quotation, issued_on: "2026-04-01" }
  const old = sale.orderOf(first.id, await approveQuotation(sale, first))
  const amended = {
    ...first,
    issued_on: "2026-04-02",
    lines: [{ ...first.lines[0]!, unit_minor: 110 }],
    total_minor: 210,
  }
  await sale.save("commerce/quotations", { ...amended, expected_revision: 2 })
  await sale.save("commerce/quotations", { ...amended, expected_revision: 3, status: "submitted" })
  expect((await sale.take(old)).status).toBe(409)
  const path = `commerce/quotations?id=${first.id}&history=true&status=submitted&customer_id=${sale.party.id}&customer_name=buyer`
  const result = (await (await sale.call(path)).json()) as {
    data: { approval_payload: Record<string, unknown> }[]
  }
  expect(result).toMatchObject({
    data: [
      { revision: 4, total_minor: 210 },
      { revision: 2, total_minor: 190 },
    ],
  })
  const range =
    path + "&currency=JPY&max_amount_minor=190&issued_from=2026-04-01&issued_to=2026-04-01"
  expect(await (await sale.call(range)).json()).toMatchObject({ data: [{ revision: 2 }] })
  expect((await sale.call(path + "&min_amount_minor=1")).status).toBe(400)
  const request = await sale.review.submit(result.data[0]!.approval_payload)
  await sale.review.approve(request, 1)
  await sale.review.approve(request, 2)
  const order = { ...sale.orderOf(first.id, request.id), quotation_revision: 4 }
  expect((await sale.take(order)).status).toBe(200)
  expect(await (await sale.call("commerce/orders?id=" + order.id)).json()).toMatchObject({
    data: [{ quotation_revision: 4, agreement: { total_minor: 210 } }],
  })
})

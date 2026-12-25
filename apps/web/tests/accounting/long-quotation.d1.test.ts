import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"
import { prepareReview } from "@tests/prepare-review"
import { countLocalD1Queries } from "@tests/system/count-local-d1-queries.test-support"

const reviewed = { order: "quotation_review@1:JPY", invoice: "invoice_review@1" }

/** 取引先、価格表、その料金を持つ商品、商談、発行者の登録まで済ませ、問い合わせの回数を数える。 */
async function setup() {
  let queries = 0
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,offering,opportunity,activity,quotation,order,contract,project,tax,invoice",
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "offering:read",
      "offering:write",
      "opportunity:read",
      "opportunity:write",
      "opportunity:stage",
      "quotation:read",
      "quotation:write",
      "order:read",
      "order:write",
      "project:write",
      "tax:read",
      "tax:write",
      "invoice:read",
      "invoice:write",
    ],
    0,
    {},
    (database) =>
      createGovernanceTaskTestContext(countLocalD1Queries(database, () => (queries += 1)).database),
  )
  const post = async (path: string, body: unknown, procedure?: string) => {
    const response = await api.call(path, body, undefined, undefined, procedure)
    expect(response.status, `${path} ${await response.clone().text()}`).toBe(200)
  }
  const party = {
    id: crypto.randomUUID(),
    name: "Example Customer",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  const priceList = {
    id: crypto.randomUUID(),
    name: "Wholesale",
    status: "active",
    expected_revision: 0,
  }
  const plan = {
    id: crypto.randomUUID(),
    name: "Standard",
    prices: [
      {
        currency: "JPY",
        price_list_id: priceList.id,
        amount_minor: 3000,
        starts_on: "2020-01-01",
        ends_on: null,
      },
    ],
  }
  const product = {
    id: crypto.randomUUID(),
    name: "Example service",
    code: "SVC",
    type: "service",
    status: "active",
    plans: [plan],
    expected_revision: 0,
  }
  const lead = {
    id: crypto.randomUUID(),
    name: "Example",
    customer_id: party.id,
    stage_id: (await registerOpportunityStage(api.call)).id,
    close_on: null,
    owner_employee_id: null,
    organization_unit_id: null,
    stakeholders: [],
    expected_revision: 0,
    reason: "Register",
  }
  await post("external/counterparties", await api.subjectOf(party))
  await post("catalog/price-lists", priceList)
  await post("catalog/offerings", product)
  await post("commerce/opportunities", lead)
  await post("accounting/taxes/profiles", {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Company",
    subject: { type: "self" },
    taxable: "taxable",
    registrations: [{ number: "T1234567890123", effective_on: "2023-10-01", expires_on: null }],
    confirmation: null,
    invoice_rounding: "floor",
    status: "active",
    change: { type: "registered" },
    reason: "Register",
  })
  const reviews = {
    quotation: await prepareReview(api.fixture, api.call, "quotation_review"),
    invoice: await prepareReview(api.fixture, api.call, "invoice_review"),
  }
  /** 今の版の本文を申請し、本人以外の二人が承認する。 */
  const approve = async (path: string, review: (typeof reviews)["quotation"]) => {
    const listed: { data: { approval_payload: Record<string, unknown> }[] } = await (
      await api.call(path)
    ).json()
    const application = await review.submit(listed.data[0]!.approval_payload)
    await review.approve(application, 1)
    await review.approve(application, 2)

    return application.id
  }

  return { ...api, party, product, plan, lead, post, reviews, approve, queries: () => queries }
}

type Prepared = Awaited<ReturnType<typeof setup>>

const draftOf = (api: Prepared, count: number, terms: string) => ({
  id: crypto.randomUUID(),
  name: "Offer",
  number: crypto.randomUUID(),
  opportunity_id: api.lead.id,
  customer_id: api.party.id,
  customer_name: api.party.name,
  customer_revision: 1,
  lines: Array.from({ length: count }, (_, index) => ({
    offering_id: api.product.id,
    offering_revision: 1,
    offering_name: api.product.name,
    plan_id: api.plan.id,
    quantity: 2,
    list_unit_minor: 3000,
    unit_minor: 1000 + index,
    discount_minor: 0,
  })),
  total_minor: Array.from({ length: count }, (_, index) => 2 * (1000 + index)).reduce(
    (sum, amount) => sum + amount,
    0,
  ),
  currency: "JPY",
  price_list_id: api.plan.prices[0]!.price_list_id,
  discount_reason: "Volume",
  terms,
  valid_through: "2099-01-01",
  expected_revision: 0,
  status: "draft",
  reason: "Prepare",
})

type Draft = ReturnType<typeof draftOf>

/** 見積を提出し、承認を受けて受注する。 */
async function takeOrder(api: Prepared, draft: Draft) {
  await api.post("commerce/quotations", draft)
  await api.post("commerce/quotations", { ...draft, status: "submitted", expected_revision: 1 })
  const order = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    quotation_id: draft.id,
    quotation_revision: 2,
    application_number: await api.approve(
      `commerce/quotations?id=${draft.id}`,
      api.reviews.quotation,
    ),
    confirmation_reference: "CONF-1",
    status: "confirmed",
    reason: "Confirmed",
  }
  const key = crypto.randomUUID()

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const saved = await api.call("commerce/orders", order, key, undefined, reviewed.order)
    expect(await saved.json()).toMatchObject({ id: order.id, revision: 1 })
  }

  return order
}

/** 受注の `from` 行目からを全て写した請求書の下書き。 */
const invoiceOf = (api: Prepared, draft: Draft, orderId: string, from: number) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  kind: "invoice",
  number: crypto.randomUUID(),
  original: null,
  basis: { type: "order", order_id: orderId },
  counterparty: { id: api.party.id, revision: 1, name: api.party.name },
  issued_on: "2027-04-10",
  due_on: "2027-05-31",
  price_basis: "exclusive",
  lines: draft.lines.slice(from - 1).map((line, index) => ({
    description: line.offering_name,
    quantity: line.quantity,
    unit_minor: line.unit_minor,
    discount_minor: line.discount_minor,
    amount_minor: line.quantity * line.unit_minor,
    tax: {
      category: "standard",
      taxed_on: "2027-04-10",
      date_basis: "delivery",
      transitional: null,
    },
    order_line: from + index,
  })),
  note: null,
  status: "draft",
  change: { type: "drafted" },
  reason: "Bill the customer",
})

/** 請求書を下書きし、承認を受けて交付した応答を返す。 */
async function issue(api: Prepared, draft: ReturnType<typeof invoiceOf>) {
  await api.post("accounting/invoices", draft)
  const application = await api.approve(`accounting/invoices?id=${draft.id}`, api.reviews.invoice)

  return api.call(
    "accounting/invoices",
    {
      ...draft,
      expected_revision: 1,
      status: "issued",
      change: { type: "issued", application_number: application },
      reason: "Approved",
    },
    undefined,
    undefined,
    reviewed.invoice,
  )
}

const projectOf = (api: Prepared, orderId: string, line: number) => ({
  id: crypto.randomUUID(),
  kind: "project",
  expected_revision: 0,
  name: "Delivery",
  customer_id: api.party.id,
  offering_id: api.product.id,
  owner_employee_id: api.fixture.creator.employeeId,
  description: "",
  status: "planned",
  starts_on: null,
  due_on: null,
  planned_minutes: null,
  remaining_minutes: null,
  work_items: [],
  allocation: { order_id: orderId, line_number: line, quantity: 1 },
  reason: "Deliver",
})

test("200行の見積が、承認、受注、請求、案件まで通り、問い合わせの回数は行の数で増えない", async () => {
  const api = await setup()
  const run = async (count: number) => {
    const started = api.queries()
    const draft = draftOf(api, count, "Article. ".repeat(400).trim())
    const order = await takeOrder(api, draft)
    const issued = await issue(api, invoiceOf(api, draft, order.id, 1))
    expect(issued.status, await issued.clone().text()).toBe(200)
    await api.post("work/projects", projectOf(api, order.id, count))

    return { draft, order, queries: api.queries() - started }
  }
  const short = await run(2)
  const long = await run(200)
  expect(long.queries).toBe(short.queries)
  expect(await (await api.call(`commerce/orders?id=${long.order.id}`)).json()).toMatchObject({
    data: [{ agreement: { lines: long.draft.lines, terms: long.draft.terms } }],
  })
  const listed: { data: { status: string; lines: unknown[] }[] } = await (
    await api.call("accounting/invoices")
  ).json()
  expect(
    listed.data
      .toSorted((a, b) => a.lines.length - b.lines.length)
      .map((invoice) => [invoice.status, invoice.lines.length]),
  ).toEqual([
    ["issued", 2],
    ["issued", 200],
  ])

  const twice = await issue(api, invoiceOf(api, long.draft, long.order.id, 200))
  expect(twice.status).toBe(409)
  expect(await twice.text()).toContain("invoice_order_line_billed")
  const missing = await api.call("work/projects", projectOf(api, long.order.id, 201))
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("order_reference_invalid")
})

test("見積は、行の数、数量、条件の長さで断らず、要求の本文が大きすぎるときだけ断る", async () => {
  const api = await setup()
  const terms = "x".repeat(300_000)
  const small = draftOf(api, 1500, terms)
  const bulk = { ...small.lines[0]!, quantity: 3_000_000 }
  const order = await takeOrder(api, {
    ...small,
    lines: [bulk, ...small.lines.slice(1)],
    total_minor: small.total_minor + (bulk.quantity - 2) * bulk.unit_minor,
  })
  expect(await (await api.call(`commerce/orders?id=${order.id}`)).json()).toMatchObject({
    data: [{ status: "confirmed", agreement: { terms } }],
  })
  const oversized = await api.call("commerce/quotations", draftOf(api, 1, "x".repeat(1_000_000)))
  expect(oversized.status).toBe(413)
})

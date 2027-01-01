import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { purchasePayment } from "@tests/accounting/purchase-payment.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { endEmployment } from "@tests/company/end-employment.test-support"
import { RecordInvoicePayment } from "@open-base/core/accounting/invoice/application/record-invoice-payment"
import { RecordInvoice } from "@open-base/core/accounting/invoice/application/record-invoice"
import { concurrentRetry } from "@tests/accounting/concurrent-retry.test-support"
import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { employedApiFixture } from "@tests/employed-api"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"
import { prepareReview } from "@tests/prepare-review"
import { countLocalD1Queries } from "@tests/system/count-local-d1-queries.test-support"

const reviewed = { order: "quotation_review@1:JPY", invoice: "invoice_review@1" }

/** 取引先、価格表、その料金を持つ商品、商談、発行者の登録まで済ませ、問い合わせの回数を数える。 */
async function setup(books = false) {
  const storage = createAttachmentStorage()
  let queries = 0
  const api = await employedApiFixture(
    "/",
    "lead,person,affiliation,contact,counterparty,organization,offering,opportunity,activity,quotation,order,contract,project,tax,invoice,billing,journal,revenue",
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "organization:write",
      ...["lead", "person", "affiliation", "contact"].flatMap((key) => [
        key + ":read",
        key + ":write",
      ]),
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
      "invoice:payment",
      "billing:read",
      "billing:write",
      "revenue:write",
      "revenue:read",
      "journal:chart",
      "journal:read",
      "journal:write",
      "journal:close",
      "employee:read",
      "iam:read",
      "application:read:all",
    ],
    0,
    books
      ? { ...storage.env, INVOICE_JOURNAL_ACCOUNTS: "receivable=130,revenue=400,tax=240,cash=100" }
      : {},
    (database) =>
      createGovernanceTaskTestContext(countLocalD1Queries(database, () => (queries += 1)).database),
  )
  const post = async (path: string, body: unknown, procedure?: string) => {
    const response = await api.call(path, body, undefined, undefined, procedure)
    expect(response.status, `${path} ${await response.clone().text()}`).toBe(200)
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
  const lead = leadOf({ company_name: "Example Customer", person_name: "Example Buyer" })
  await post("marketing/leads", lead)
  const conversion = {
    expected_revision: 1,
    organization_id: null,
    person_id: null,
    opportunity: {
      name: "Example",
      stage_id: (await registerOpportunityStage(api.call)).id,
      close_on: null,
      amount_yen: 2000,
      owner_employee_id: null,
      organization_unit_id: null,
      campaign_id: null,
    },
  }
  const conversionKey = crypto.randomUUID()
  const convert = () =>
    api.call("marketing/leads/" + lead.id + "/conversion", conversion, conversionKey)
  const response = await convert()
  expect(response.status, await response.clone().text()).toBe(200)
  const converted: { counterparty_id: string; opportunity_id: string } = await response.json()
  expect(await (await convert()).json()).toEqual(converted)
  const party = { id: converted.counterparty_id, name: "Example Customer" }
  await post("catalog/price-lists", priceList)
  await post("catalog/offerings", product)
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

  return {
    ...api,
    storage,
    party,
    product,
    plan,
    opportunityId: converted.opportunity_id,
    post,
    reviews,
    approve,
    queries: () => queries,
  }
}

type Prepared = Awaited<ReturnType<typeof setup>>

const draftOf = (api: Prepared, count: number, terms: string) => ({
  id: crypto.randomUUID(),
  name: "Offer",
  number: crypto.randomUUID(),
  opportunity_id: api.opportunityId,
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

test("受注明細の一部を交付でき、値引きは全量で一致し、重なる範囲の再請求は断る", async () => {
  const api = await setup()
  const quote = draftOf(api, 1, "Split")
  quote.lines[0]!.quantity = 3
  quote.lines[0]!.discount_minor = 100
  quote.total_minor = 2900
  const order = await takeOrder(api, quote)
  function portion(start: number, discount: number) {
    const draft = invoiceOf(api, quote, order.id, 1)
    return {
      ...draft,
      lines: [
        {
          ...draft.lines[0]!,
          order_start: start,
          quantity: 1,
          discount_minor: discount,
          amount_minor: 1000 - discount,
        },
      ],
    }
  }
  for (const invalid of [portion(4, 33), portion(1, 34)]) {
    expect((await api.call("accounting/invoices", invalid)).status).toBe(409)
  }
  expect((await issue(api, portion(3, 34))).status).toBe(200)
  expect((await issue(api, portion(1, 33))).status).toBe(200)
  const overlap = await issue(api, portion(1, 33))
  expect(overlap.status).toBe(409)
  expect(await overlap.text()).toContain("invoice_order_line_billed")
  expect((await issue(api, portion(2, 33))).status).toBe(200)
})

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

test("同じ会社で引き合い・見積・受注・請求・消込、購買・支払、退職を経て、全月と年度を締め、翌期に残額を回収する", async () => {
  const api = await setup(true)
  const quote = draftOf(api, 1, "One delivery")
  const order = await takeOrder(api, quote)
  const planId = crypto.randomUUID()
  const issuedOn = "2026-04-10"
  const draft = {
    ...invoiceOf(api, quote, order.id, 1),
    issued_on: issuedOn,
    due_on: "2026-05-31",
    billing_plan: { id: planId, revision: 1, line: 1 },
  }
  draft.lines[0]!.tax.taxed_on = issuedOn
  await api.post("accounting/billing-plans", {
    id: planId,
    expected_revision: 0,
    name: "Delivery",
    basis: { type: "order", id: order.id },
    counterparty: draft.counterparty,
    currency: "JPY",
    price_basis: draft.price_basis,
    total_minor: quote.total_minor,
    lines: [
      {
        number: 1,
        billing_on: draft.issued_on,
        due_on: draft.due_on,
        amount_minor: quote.total_minor,
        status: "planned",
        billed_on: null,
        reference: null,
      },
    ],
    change: { type: "planned" },
    reason: "Agreed schedule",
  })
  const plan = async () => (await api.call(`accounting/billing-plans?id=${planId}`)).json()
  await api.post("accounting/invoices", draft)
  const command = {
    ...draft,
    expected_revision: 1,
    status: "issued",
    change: {
      type: "issued",
      application_number: await api.approve(
        `accounting/invoices?id=${draft.id}`,
        api.reviews.invoice,
      ),
    },
  }
  const key = crypto.randomUUID()
  const send = () => api.call("accounting/invoices", command, key, undefined, reviewed.invoice)
  // 一部の保存だけで終わらず、勘定科目をそろえてから同じ交付を再試行できる。
  const failed = await send()
  expect(failed.status).toBe(409)
  expect(await failed.text()).toContain("journal_account_invalid")
  expect(await plan()).toMatchObject({ data: [{ revision: 1, billed_minor: 0 }] })
  for (const [code, name, category] of [
    ["100", "Cash", "asset"],
    ["130", "Receivables", "asset"],
    ["240", "Tax", "liability"],
    ["400", "Sales", "revenue"],
  ]) {
    await api.post("accounting/journals/accounts", {
      id: crypto.randomUUID(),
      expected_revision: 0,
      code,
      name,
      category,
      valid_from: "2020-01-01",
      valid_until: null,
      sub_accounts: [],
      status: "active",
      change: { type: "registered" },
      reason: "Register",
    })
  }
  // 予定を読んだ後、仕訳を読む直前に同じ要求が確定する。仕訳の下書きに別の ID を振っていても一度の交付として返す。
  const first = await concurrentRetry(
    api.fixture.context.env,
    RecordInvoice.prototype,
    /from "journal_entry_revisions"/i,
    send,
  )
  for (const response of [first, await send()]) {
    expect(await response.json()).toMatchObject({ id: draft.id, revision: 2 })
  }
  expect(await plan()).toMatchObject({
    data: [
      {
        revision: 2,
        billed_minor: 2000,
        fully_billed: true,
        lines: [
          { status: "billed", billed_on: issuedOn, reference: draft.number, invoice_id: draft.id },
        ],
      },
    ],
  })
  const paymentId = crypto.randomUUID()
  const payment = {
    id: paymentId,
    expected_revision: 0,
    counterparty: draft.counterparty,
    received_on: "2026-05-10",
    amount_minor: 2200,
    method: "bank_transfer",
    reference: null,
    allocations: [{ invoice_id: draft.id, amount_minor: 2200 }],
    status: "active",
    change: { type: "recorded" },
    reason: "Received",
  }
  const paymentKey = crypto.randomUUID()
  await concurrentRetry(
    api.fixture.context.env,
    RecordInvoicePayment.prototype,
    /from "journal_entry_revisions"/i,
    () => api.call("accounting/invoices/payments", payment, paymentKey),
  )
  expect(await (await api.call("accounting/invoices/receivables")).json()).toMatchObject({
    data: [],
  })
  const review = await prepareReview(api.fixture, api.call, "journal_review")
  const path = "accounting/journals/entries"
  const drafts: {
    data: { id: string; revision: number; source: { record_id: string }; [key: string]: unknown }[]
  } = await (await api.call(path + "?status=draft")).json()
  expect(drafts.data.map((entry) => entry.source.record_id).sort()).toEqual(
    [draft.id, paymentId].sort(),
  )
  const postEntry = async (entry: (typeof drafts.data)[number]) => {
    await api.post(
      path,
      {
        id: entry.id,
        expected_revision: entry.revision,
        entry_date: entry.entry_date,
        fiscal_transfer: entry.fiscal_transfer,
        organization_id: entry.organization_id,
        description: entry.description,
        counterparty: entry.counterparty,
        lines: entry.lines,
        tax: entry.tax,
        source: entry.source,
        corrects: entry.corrects,
        evidence: entry.evidence,
        status: "posted",
        change: {
          type: "posted",
          application_number: await api.approve(`${path}?id=${entry.id}`, review),
        },
        reason: "Approved",
      },
      "journal_review@1",
    )
  }
  for (const entry of drafts.data) {
    await postEntry(entry)
  }
  const balance = await api.call("accounting/journals/trial-balances?from=2026-01-01&to=2026-12-31")
  expect(await balance.json()).toMatchObject({
    balanced: true,
    debit_minor: 4400,
    credit_minor: 4400,
    accounts: [
      { code: "100", closing_minor: 2200 },
      { code: "130", closing_minor: 0 },
      { code: "240", closing_minor: 200 },
      { code: "400", closing_minor: 2000 },
    ],
  })
  // 開業時の出資と仕入を含めて一社の帳簿にする。
  for (const [code, name] of [
    ["300", "Capital"],
    ["310", "Retained earnings"],
  ]) {
    await api.post("accounting/journals/accounts", {
      id: crypto.randomUUID(),
      expected_revision: 0,
      code,
      name,
      category: "equity",
      valid_from: "2020-01-01",
      valid_until: null,
      sub_accounts: [],
      status: "active",
      change: { type: "registered" },
      reason: "Register",
    })
  }
  const draftsToPost = async (expected: number) => {
    const result: typeof drafts = await (await api.call(path + "?status=draft")).json()
    expect(result.data).toHaveLength(expected)
    for (const entry of result.data) {
      await postEntry(entry)
    }
  }
  const capital = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    entry_date: "2026-01-01",
    description: "Initial capital",
    counterparty: null,
    lines: ["debit", "credit"].map((side) => ({
      side,
      account_code: side === "debit" ? "100" : "300",
      sub_account_code: null,
      amount_minor: 1_000_000,
      role: "amount",
      tax: null,
      memo: null,
    })),
    tax: null,
    source: null,
    corrects: null,
    evidence: [],
    status: "draft",
    change: { type: "drafted" },
    reason: "Register",
  }
  await api.post(path, capital)
  await draftsToPost(1)
  await purchasePayment(api, review)
  const former = api.fixture.people[3]!
  await endEmployment(api.db, former.employeeId)
  expect(
    (
      await api.call(
        "accounting/payment-requests",
        undefined,
        undefined,
        "payment-request",
        undefined,
        former,
      )
    ).status,
  ).toBe(401)
  expect(
    await (
      await api.call("company/employee-lifecycle/offboarding?employee_id=" + former.employeeId)
    ).json(),
  ).toMatchObject({
    employment: "retired",
    recovery: "pending",
    accounts: { open: 1 },
  })
  // 二件目は半額を翌期に受け取る。期末の売掛を請求、仕訳、翌期首の三つから確かめる。
  const december = draftOf(api, 1, "Year end")
  const secondOrder = await takeOrder(api, december)
  const second = {
    ...invoiceOf(api, december, secondOrder.id, 1),
    issued_on: "2026-12-15",
    due_on: "2027-01-31",
  }
  second.lines[0]!.tax.taxed_on = second.issued_on
  expect((await issue(api, second)).status).toBe(200)
  const receive = async (received_on: string) => {
    const part = {
      ...payment,
      id: crypto.randomUUID(),
      received_on,
      amount_minor: 1100,
      allocations: [{ invoice_id: second.id, amount_minor: 1100 }],
    }
    const retry = crypto.randomUUID()
    for (const attempt of [1, 2]) {
      const received = await api.call("accounting/invoices/payments", part, retry)
      expect(received.status, String(attempt) + " " + (await received.clone().text())).toBe(200)
    }
  }
  await receive("2026-12-25")
  await draftsToPost(2)
  const receivables = "accounting/invoices/receivables"
  expect(await (await api.call(receivables)).json()).toMatchObject({
    data: [{ invoice_id: second.id, outstanding_minor: 1100 }],
  })
  await api.post("accounting/revenue-schedules", {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "December delivery",
    basis: { type: "order", id: secondOrder.id, line_number: 1 },
    counterparty: second.counterparty,
    total_minor: 2000,
    currency: "JPY",
    price_basis: "exclusive",
    lines: [
      { month: "2026-12", amount_minor: 2000, status: "recorded", recorded_on: second.issued_on },
    ],
    change: { type: "planned" },
    reason: "Delivered",
  })
  const reconciliation =
    "accounting/revenue-schedules/totals?from=2026-12&to=2026-12&reconcile=journal"
  const balances = "accounting/journals/trial-balances"
  const year = balances + "?from=2026-01-01&to=2026-12-31&transfer_to=310"
  const before: { statements: { transfer: Record<string, unknown> } } = await (
    await api.call(year)
  ).json()
  await api.post(path, { ...before.statements.transfer, id: crypto.randomUUID() })
  await draftsToPost(1)
  const periods = "accounting/journals/periods"
  const token = await seedSystemStepUpGrant(
    { database: api.db },
    api.person.accountId,
    api.fixture.at,
  )
  const close = async (period: Record<string, string>) => {
    const application = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      period,
      status: "open",
      pending: "close",
      change: { type: "close_requested" },
      reason: "Close period",
    }
    await api.post(periods, application, "journal_review@1")
    const decision = {
      ...application,
      expected_revision: 1,
      status: "closed",
      pending: null,
      change: {
        type: "closed",
        application_number: await api.approve(periods + "?id=" + application.id, review),
      },
    }
    const key = crypto.randomUUID()
    const closed = await api.call(
      periods,
      decision,
      key,
      undefined,
      "journal_review@1",
      undefined,
      undefined,
      { "x-system-step-up": token },
    )
    expect(closed.status, await closed.clone().text()).toBe(200)
  }
  for (let month = 1; month <= 12; month++) {
    await close({ type: "month", month: "2026-" + String(month).padStart(2, "0") })
  }
  await close({ type: "year", starts_on: "2026-01-01", ends_on: "2026-12-31" })
  expect(await (await api.call(reconciliation)).json()).toMatchObject({
    reconciliation: {
      status: "matched",
      recorded_minor: 2000,
      journal_minor: 2000,
      difference_minor: 0,
    },
  })
  const closedBooks = await (await api.call(year)).json()
  expect(closedBooks).toMatchObject({
    balanced: true,
    statements: {
      profit_and_loss: { revenue_minor: 4000, expenses_minor: 500000, profit_minor: -496000 },
      balance_sheet: {
        assets_minor: 504400,
        liabilities_minor: 400,
        equity_minor: 504000,
        balanced: true,
      },
      transfer: null,
    },
    accounts: expect.arrayContaining([
      expect.objectContaining({ code: "130", closing_minor: 1100 }),
      expect.objectContaining({ code: "210", closing_minor: 0 }),
    ]),
  })
  await receive("2027-01-10")
  await draftsToPost(1)
  expect(await (await api.call(receivables)).json()).toMatchObject({ data: [] })
  expect(
    await (await api.call(balances + "?from=2027-01-01&to=2027-01-31&statements=1")).json(),
  ).toMatchObject({
    balanced: true,
    accounts: expect.arrayContaining([
      expect.objectContaining({ code: "100", opening_minor: 503300, closing_minor: 504400 }),
      expect.objectContaining({ code: "130", opening_minor: 1100, closing_minor: 0 }),
    ]),
    statements: { profit_and_loss: { profit_minor: 0 } },
  })
  expect(await (await api.call(year)).json()).toEqual(closedBooks)
})

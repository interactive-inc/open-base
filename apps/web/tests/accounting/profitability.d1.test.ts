import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"

type Json = Record<string, unknown>

const projects = "accounting/profitability/projects"
const offerings = "accounting/profitability/offerings"
const rates = "accounting/profitability/labor-rates"

/** 取引先、案件、商品と、採算を読む人を用意する。受注、購買、経費、仕訳は、版の表に直接入れる。 */
async function setup() {
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,project,offering,inventory,revenue,profitability",
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "project:read",
      "project:write",
      "project:record",
      "offering:read",
      "offering:write",
      "inventory:read",
      "inventory:write",
      "inventory:movement",
      "revenue:read",
      "revenue:write",
      "profitability:read",
      "profitability:write",
    ],
    0,
  )
  const { call, db, person, subjectOf } = api
  const send = async (path: string, body: Json) => {
    const response = await call(path, body)
    return { status: response.status, text: await response.text() }
  }
  const save = async (path: string, body: Json) =>
    expect(await send(path, body)).toMatchObject({ status: 200 })
  const read = async (path: string) => {
    const response = await call(path)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Json[] }).data
  }
  const append = (table: string, id: string, snapshot: Json, recordedAt: string, revision = 1) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        recordedAt,
        JSON.stringify({ id, expected_revision: revision - 1, ...snapshot }),
      )
      .run()
  const party = {
    id: crypto.randomUUID(),
    name: "Example Trading",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  await save("external/counterparties", await subjectOf(party))
  const projectOf = (extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "project",
    name: "Example project",
    customer_id: party.id,
    offering_id: null,
    owner_employee_id: person.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    work_items: [],
    ...extra,
  })
  const rateOf = (extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    project_id: null,
    hourly_yen: 6000,
    effective_on: "2020-01-01",
    status: "active",
    reason: "Standard rate",
    ...extra,
  })
  return { ...api, send, save, read, append, party, projectOf, rateOf }
}

test("案件の採算は売上の計上、購買、経費、工数を足し引きし、単価の無い工数があれば利益を推測しない", async () => {
  const { save, send, read, append, party, projectOf, rateOf, db, call } = await setup()
  const project = projectOf()
  await save("work/projects", project)
  for (const [worked_on, minutes] of [
    ["2020-04-01", 90],
    ["2020-05-01", 60],
  ] as const) {
    await save("work/projects", {
      id: crypto.randomUUID(),
      kind: "effort",
      expected_revision: 0,
      project_id: project.id,
      work_item_id: null,
      worked_on,
      minutes,
      status: "recorded",
    })
  }
  const one = async () => (await read(`${projects}?id=${project.id}`))[0]!
  expect(await one()).toMatchObject({
    costs: { labor: { minutes: 150, unrated_minutes: 150, amount_minor: null } },
    actual_profit_minor: null,
    unavailable: ["labor_rate_missing", "revenue_missing"],
  })
  // 同じ日から効く共通の単価は一つだけで、案件の単価は効く日から共通の単価より先に使う。
  await save(rates, rateOf())
  const taken = await send(rates, rateOf())
  expect(taken.status).toBe(409)
  expect(taken.text).toContain("labor_rate_effective_date_taken")
  await save(
    rates,
    rateOf({ project_id: project.id, hourly_yen: 9000, effective_on: "2020-05-01" }),
  )
  const unknown = await send(rates, rateOf({ project_id: crypto.randomUUID() }))
  expect(unknown.text).toContain("labor_rate_project_unavailable")
  await save("accounting/revenue-schedules", {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example revenue",
    basis: { type: "project", id: project.id },
    counterparty: { id: party.id, revision: 1, name: party.name },
    currency: "JPY",
    price_basis: "inclusive",
    total_minor: 200000,
    lines: [
      { month: "2020-04", amount_minor: 120000, status: "recorded", recorded_on: "2020-04-30" },
      { month: "2020-05", amount_minor: 80000, status: "planned", recorded_on: null },
    ],
    change: { type: "planned" },
    reason: "Agreed",
  })
  const at = "2020-04-01T00:00:00.000Z"
  await append(
    "purchase_catalog_revisions",
    crypto.randomUUID(),
    {
      counterparty_id: party.id,
      status: "received",
      currency: "JPY",
      lines: [
        { quantity: 10, unit_minor: 1000, amount_minor: 10000, project_id: project.id },
        { quantity: 1, unit_minor: 7777, amount_minor: 7777 },
      ],
      receipts: [{ quantities: [4, 1] }],
      inspections: [{ result: "accepted" }],
    },
    at,
  )
  // 明細の表は経費の版から作られる。ここでは集計だけを確かめるので、直接入れる。
  for (const [status, amount] of [
    ["approved", 1000],
    ["reimbursed", 2000],
    ["draft", 500],
    ["voided", 9000],
  ] as const) {
    await db
      .prepare(
        "INSERT INTO expense_lines(expense_id,line_no,revision,status,spent_on,project_id,organization_id,amount_minor) VALUES(?,1,1,?,'2020-04-01',?,NULL,?)",
      )
      .bind(crypto.randomUUID(), status, project.id, amount)
      .run()
  }
  for (const [code, category] of [
    ["400", "revenue"],
    ["600", "expense"],
    ["100", "asset"],
  ]) {
    await append(
      "journal_account_revisions",
      crypto.randomUUID(),
      {
        code,
        category,
        status: "active",
        valid_from: "2020-01-01",
        valid_until: null,
        sub_accounts: [],
        change: { type: "registered" },
      },
      at,
    )
  }
  const line = (side: string, account_code: string, amount_minor: number, extra: Json = {}) => ({
    side,
    account_code,
    amount_minor,
    role: "amount",
    ...extra,
  })
  const entry = {
    entry_date: "2020-04-30",
    total_minor: 120000,
    tax: null,
    lines: [
      line("debit", "600", 4000, { project_id: project.id }),
      line("debit", "600", 6000),
      line("debit", "100", 110000, { project_id: project.id }),
      line("credit", "400", 120000, { project_id: project.id }),
    ],
  }
  const posting = crypto.randomUUID()
  await append(
    "journal_entry_revisions",
    posting,
    { ...entry, status: "draft", change: { type: "drafted" } },
    at,
  )
  expect(await one()).toMatchObject({ posted: { revenue_minor: 0, expense_minor: 0 } })
  await append(
    "journal_entry_revisions",
    posting,
    {
      ...entry,
      status: "posted",
      change: { type: "posted" },
      approval: { application_number: 1 },
    },
    at,
    2,
  )
  expect(await one()).toMatchObject({
    posted: { revenue_minor: 120000, expense_minor: 4000 },
    revenue: { contracted_minor: null, scheduled_minor: 200000, recorded_minor: 120000 },
    costs: {
      purchases: { requested_minor: 0, ordered_minor: 10000, accepted_minor: 4000 },
      expenses: { approved_minor: 3000, draft_minor: 500 },
      // 90分 × 6000円 と 60分 × 9000円。
      labor: { minutes: 150, unrated_minutes: 0, amount_minor: 18000 },
    },
    forecast_profit_minor: 200000 - 10000 - 3000 - 18000,
    actual_profit_minor: 120000 - 4000 - 3000 - 18000,
    unavailable: [],
    mixes_price_basis: false,
  })
  // 単価の指す案件は消さず、監査には識別子と版だけを残す。
  const planned = projectOf()
  await save("work/projects", planned)
  await save(rates, rateOf({ project_id: planned.id }))
  const removed = await call(
    `work/projects/${planned.id}?kind=project&expected_revision=1`,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {},
    "DELETE",
  )
  expect(removed.status).toBe(409)
  const audited = await db
    .prepare("SELECT * FROM system_audit_events WHERE target_type = 'project_profit'")
    .all()
  expect(audited.results.length).toBeGreaterThan(0)
  expect(JSON.stringify(audited.results)).not.toContain("120000")
})

test("請求だけをした案件は、予定から交付した請求書と受注の明細の請求書から、返還を引いて実績を答える", async () => {
  const { save, read, append, party, projectOf } = await setup()
  const at = "2020-04-01T00:00:00.000Z"
  const project = projectOf()
  await save("work/projects", project)
  const item = (amount_minor: number, order_line: number | null = null) => ({
    description: "Example work",
    quantity: 1,
    unit_minor: amount_minor,
    discount_minor: 0,
    amount_minor,
    order_line,
  })
  const taxOf = (amount: number) => ({
    consideration_minor: amount,
    tax_minor: 0,
    total_minor: amount,
    groups: [{ tax_minor: 0 }],
  })
  const invoice = (lines: ReturnType<typeof item>[], extra: Json = {}) => ({
    tax_result: taxOf(lines.reduce((sum, line) => sum + line.amount_minor, 0)),
    total_minor: lines.reduce((sum, line) => sum + line.amount_minor, 0),
    issued_on: "2020-04-01",
    due_on: "2020-04-30",
    kind: "invoice",
    original: null,
    basis: null,
    counterparty: { id: party.id, revision: 1, name: party.name },
    price_basis: "exclusive",
    lines,
    status: "issued",
    ...extra,
  })
  const ids = { billed: crypto.randomUUID(), voided: crypto.randomUUID() }
  await append(
    "billing_plan_revisions",
    crypto.randomUUID(),
    {
      name: "Example plan",
      basis: { type: "project", id: project.id },
      lines: [
        { number: 1, status: "billed", invoice_id: ids.billed },
        { number: 2, status: "billed", invoice_id: ids.voided },
        { number: 3, status: "planned" },
      ],
    },
    at,
  )
  const put = async (id: string, value: Json, statuses = ["draft", "issued"]) => {
    for (const [index, status] of statuses.entries()) {
      await append(
        "invoice_revisions",
        id,
        { ...value, status, approval: { application_number: 1 } },
        at,
        index + 1,
      )
    }
  }
  const one = async () => (await read(`${projects}?id=${project.id}`))[0]!
  expect(await one()).toMatchObject({ revenue: { invoiced_minor: null, actual_source: null } })
  await put(ids.billed, invoice([item(700), item(300)]))
  await put(ids.voided, invoice([item(5000)]), ["draft", "issued", "voided"])
  expect(await one()).toMatchObject({
    revenue: { invoiced_minor: 1000, actual_source: "invoice" },
    actual_profit_minor: 1000,
  })
  await put(
    crypto.randomUUID(),
    invoice([item(200)], { kind: "return", due_on: null, original: { invoice_id: ids.billed } }),
  )
  expect(await one()).toMatchObject({ actual_profit_minor: 800 })
})

test("責任者と担当者に限定した案件の採算と単価は、ほかの人に返さず、権限の無い人は断る", async () => {
  const { save, projectOf, rateOf, fixture, db, call } = await setup()
  const project = projectOf({ member_employee_ids: [] })
  await save("work/projects", project)
  await save(rates, rateOf({ project_id: project.id }))
  const other = fixture.people[2]!
  const read = (path: string) =>
    call(path, undefined, undefined, undefined, undefined, other).then(async (response) => ({
      status: response.status,
      data: response.status === 200 ? ((await response.json()) as { data: Json[] }).data : null,
    }))
  expect(await read(projects)).toMatchObject({ status: 403 })
  await grantPermissions(db, other.accountId, ["profitability:read", "project:read"])
  expect(await read(projects)).toEqual({ status: 200, data: [] })
  expect(await read(rates)).toEqual({ status: 200, data: [] })
})

test("商品の粗利は、会社の時間帯の期間に受けた数量へ、期間の出庫の平均の原価を掛けて求める", async () => {
  const { save, read, append } = await setup()
  const offering = {
    id: crypto.randomUUID(),
    name: "Example part",
    code: "PART",
    type: "product",
    expected_revision: 0,
    status: "active",
  }
  await save("catalog/offerings", offering)
  const service = { ...offering, id: crypto.randomUUID(), code: "WORK", type: "service" }
  await save("catalog/offerings", service)
  const item = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    offering: { id: offering.id, revision: 1 },
    name: "Example part",
    code: null,
    unit: "piece",
    valuation_method: "moving_average",
    status: "active",
    effective_on: "2020-01-01",
  }
  await save("commerce/inventory/items", item)
  const warehouse = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Warehouse",
    code: null,
    status: "active",
    effective_on: "2020-01-01",
  }
  await save("commerce/inventory/locations", warehouse)
  const movement = (kind: string, effective_on: string, line: Json) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind,
    location_id: warehouse.id,
    ...(kind === "receipt" ? { purchase_id: null } : { order_id: null }),
    effective_on,
    reason: "Stock",
    evidence: [],
    lines: [{ item_id: item.id, unit: "piece", ...line }],
  })
  await save(
    "commerce/inventory/movements",
    movement("receipt", "2020-05-01", { quantity: 10, unit_cost_yen: 100 }),
  )
  await save("commerce/inventory/movements", movement("issue", "2020-05-20", { quantity: 1 }))
  await save("commerce/inventory/movements", movement("issue", "2020-06-20", { quantity: 2 }))
  const order = (recordedAt: string, quantity: number, offeringId = offering.id) =>
    append(
      "order_catalog_revisions",
      crypto.randomUUID(),
      {
        status: "confirmed",
        agreement: {
          customer_id: crypto.randomUUID(),
          currency: "JPY",
          lines: [{ offering_id: offeringId, quantity, unit_minor: 300, discount_minor: 50 }],
        },
      },
      recordedAt,
    )
  // 日本の6月は、UTC の5月31日15時から6月30日15時まで。
  await order("2020-05-31T14:59:59.999Z", 7)
  await order("2020-05-31T15:00:00.000Z", 3)
  await order("2020-06-30T14:59:59.999Z", 1)
  await order("2020-06-30T15:00:00.000Z", 7)
  await order("2020-06-10T00:00:00.000Z", 1, service.id)
  const found = await read(`${offerings}?from=2020-06-01&to=2020-06-30`)
  expect(found.find((row) => row.offering_id === offering.id)).toMatchObject({
    ordered_quantity: 4,
    ordered_minor: 1100,
    issued_quantity: 2,
    issued_cost_minor: 200,
    cost_minor: 400,
    gross_profit_minor: 700,
    unavailable: [],
  })
  expect(found.find((row) => row.offering_id === service.id)).toMatchObject({
    ordered_minor: 250,
    gross_profit_minor: null,
    unavailable: ["inventory_issue_missing"],
  })
})

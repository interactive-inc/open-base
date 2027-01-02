import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"

type Json = Record<string, unknown>

const purchases = "commerce/purchases"

/** 仕入先、部門、二つの案件、在庫の品目、勘定科目と税の設定を登録する。 */
async function setup() {
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,contract,purchase,project,offering,inventory,tax,journal",
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "purchase:read",
      "purchase:write",
      "project:read",
      "project:write",
      "offering:read",
      "offering:write",
      "inventory:read",
      "inventory:write",
      "inventory:movement",
      "tax:read",
      "tax:write",
      "journal:read",
      "journal:write",
      "journal:chart",
    ],
    0,
    { PURCHASE_JOURNAL_ACCOUNTS: "expense=600,inventory=150,payable=200,cash=100" },
  )
  const { call, db, fixture, person, subjectOf } = api
  const save = async (path: string, body: Json, procedure?: string) => {
    const response = await call(path, body, undefined, undefined, procedure)
    return { status: response.status, text: await response.text() }
  }
  const read = async <T>(path: string) => {
    const response = await call(path)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  const party = {
    id: crypto.randomUUID(),
    name: "Example Trading",
    status: "active",
    relationships: [
      { role: "supplier", starts_on: null, ends_on: null },
      { role: "customer", starts_on: null, ends_on: null },
    ],
    expected_revision: 0,
    reason: "Register",
  }
  expect((await save("external/counterparties", await subjectOf(party))).status).toBe(200)
  const { organizationUnitId: unit } = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const projectOf = (name: string) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "project",
    name,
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
  })
  const first = projectOf("First project")
  const second = projectOf("Second project")
  for (const project of [first, second]) {
    expect(await save("work/projects", project)).toMatchObject({ status: 200 })
  }
  const offering = {
    id: crypto.randomUUID(),
    name: "Example part",
    code: "PART",
    type: "product",
    expected_revision: 0,
    status: "active",
  }
  expect(await save("catalog/offerings", offering)).toMatchObject({ status: 200 })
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
  expect(await save("commerce/inventory/items", item)).toMatchObject({ status: 200 })
  expect(
    await save("accounting/taxes/profiles", {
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
    }),
  ).toMatchObject({ status: 200 })
  for (const [code, category] of [
    ["100", "asset"],
    ["150", "asset"],
    ["200", "liability"],
    ["600", "expense"],
  ]) {
    expect(
      await save("accounting/journals/accounts", {
        id: crypto.randomUUID(),
        expected_revision: 0,
        code,
        name: `Account ${code}`,
        category,
        valid_from: "2020-01-01",
        valid_until: null,
        sub_accounts: [],
        status: "active",
        change: { type: "registered" },
        reason: "Register",
      }),
    ).toMatchObject({ status: 200 })
  }
  const request = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Parts and work",
    purpose: "Deliver the projects",
    counterparty_id: party.id,
    counterparty_revision: 1,
    counterparty_name: party.name,
    contract: null,
    kind: "goods",
    currency: "JPY",
    lines: [
      {
        description: "Design",
        quantity: 1,
        unit: null,
        unit_minor: 110000,
        amount_minor: 110000,
        project_id: first.id,
        organization_id: unit,
        tax_category: "standard",
      },
      {
        description: "Part",
        quantity: 10,
        unit: "piece",
        unit_minor: 1100,
        amount_minor: 11000,
        project_id: second.id,
        item_id: item.id,
        tax_category: "standard",
      },
    ] as Json[],
    total_minor: 121000,
    scale: {
      self_capital_yen: 20_000_000,
      self_employees: 30,
      supplier_capital_yen: 5_000_000,
      supplier_employees: 4,
      supplier_declared_on: "2026-05-01",
      supplier_declaration: "Written declaration",
    },
    notice: null,
    receipts: [],
    inspections: [],
    nonconformities: [],
    negotiations: [],
    payment: null,
    status: "requested",
    change: { type: "requested" },
    reason: "Need parts",
  }
  return { ...api, save, read, party, unit, first, second, offering, item, request }
}

const ordering = {
  ordered_on: "2026-06-01",
  buyer_name: "Example Buyer",
  delivery_due_on: "2026-06-30",
  delivery_place: "Warehouse",
  inspects: true,
  inspection_due_on: "2026-07-10",
  payment_due_on: "2026-07-31",
  payment_method: "bank_transfer",
  payment_note: null,
  pending: [],
  delivery: "electronic",
  notified_on: "2026-06-01",
}

test("購買の明細が指す案件、部門、品目、税の区分を確かめ、検収と支払から部門ごとに貸借の合う仕訳の下書きを作る", async () => {
  const api = await setup()
  const { save, read, call, fixture, db, first, second, unit, item, request } = api
  const replaced = (line: number, change: Json) => ({
    ...request,
    id: crypto.randomUUID(),
    lines: request.lines.map((each, index) => (index === line ? { ...each, ...change } : each)),
  })
  for (const [invalid, code] of [
    [replaced(0, { project_id: crypto.randomUUID() }), "purchase_project_unavailable"],
    [replaced(0, { organization_id: crypto.randomUUID() }), "purchase_organization_unavailable"],
    [replaced(1, { item_id: crypto.randomUUID() }), "purchase_item_unavailable"],
    [replaced(1, { unit: "box" }), "purchase_item_unit_mismatch"],
    [replaced(0, { tax_category: "unknown" }), "purchase_tax_category_invalid"],
  ] as const) {
    const refused = await save(purchases, invalid)
    expect(refused.status).toBe(409)
    expect(refused.text).toContain(code)
  }
  expect(await save(purchases, request)).toMatchObject({ status: 200 })
  const { submit, approve } = await prepareReview(fixture, call, "purchase_review")
  const requested = await read<{ data: Json[] }>(`${purchases}?id=${request.id}`)
  const application = await submit(requested.data[0]!.approval_payload as Json)
  await approve(application, 1)
  await approve(application, 2)
  const order = {
    ...request,
    expected_revision: 1,
    notice: ordering,
    status: "ordered",
    change: { type: "ordered", application_number: application.id },
    reason: "Approved",
  }
  expect(await save(purchases, order, "purchase_review@1")).toMatchObject({ status: 200 })
  const digest = async () =>
    (await read<{ data: Json[] }>(`${purchases}?id=${request.id}`)).data[0]!.notice_digest
  const shown = await digest()
  // 費用を負担する案件は発注の後でも付け替えられ、取引先へ示した内容のハッシュは変わらない。
  const moved = {
    ...order,
    expected_revision: 2,
    lines: [order.lines[0]!, { ...order.lines[1]!, project_id: first.id }],
    change: { type: "corrected" },
    reason: "Charge to the first project",
  }
  expect(await save(purchases, moved)).toMatchObject({ status: 200 })
  expect(await digest()).toBe(shown)
  expect(
    (
      await save(purchases, {
        ...moved,
        expected_revision: 3,
        lines: [{ ...moved.lines[0]!, description: "Changed" }, moved.lines[1]!],
      })
    ).status,
  ).toBe(409)
  const received = {
    ...moved,
    expected_revision: 3,
    status: "received",
    receipts: [{ received_on: "2026-06-10", note: null, quantities: [1, 4] }],
    change: { type: "received" },
    reason: "Delivered",
  }
  expect(await save(purchases, received)).toMatchObject({ status: 200 })
  const inspected = {
    ...received,
    expected_revision: 4,
    inspections: [{ inspected_on: "2026-06-12", result: "accepted", note: null }],
    change: { type: "inspected" },
    reason: "Accepted",
  }
  expect(await save(purchases, inspected)).toMatchObject({ status: 200 })
  const drafts = async (source: string) =>
    (
      await read<{ data: Json[] }>(
        `accounting/journals/entries?search=${encodeURIComponent(source)}`,
      )
    ).data.filter((entry) => (entry.source as Json).record_id === source)
  const [acceptance] = await drafts(`${request.id}:1`)
  expect(acceptance).toMatchObject({
    status: "draft",
    entry_date: "2026-06-12",
    source: { context: "purchase", revision: 5 },
    total_minor: 114400,
    lines: [
      {
        side: "debit",
        account_code: "600",
        amount_minor: 110000,
        project_id: first.id,
        organization_id: unit,
      },
      { side: "debit", account_code: "150", amount_minor: 4400, project_id: first.id },
      { side: "credit", account_code: "200", amount_minor: 110000, organization_id: unit },
      { side: "credit", account_code: "200", amount_minor: 4400 },
    ],
    tax_result: { debit: { tax_minor: 10400 } },
  })
  const paid = {
    ...inspected,
    expected_revision: 5,
    payment: {
      paid_on: "2026-07-31",
      amount_minor: 60500,
      method: "bank_transfer",
      note: null,
      parts: [{ paid_on: "2026-07-31", amount_minor: 60500, method: "bank_transfer", note: null }],
    },
    change: { type: "paid" },
    reason: "Paid half",
  }
  expect(await save(purchases, paid)).toMatchObject({ status: 200 })
  const [payment] = await drafts(`${request.id}:1`).then((entries) =>
    entries.filter((entry) => (entry.source as Json).context === "purchase_payment"),
  )
  expect(payment).toMatchObject({
    total_minor: 60500,
    lines: [
      { side: "debit", account_code: "200", amount_minor: 55000, organization_id: unit },
      { side: "debit", account_code: "200", amount_minor: 5500 },
      { side: "credit", account_code: "100", amount_minor: 55000, organization_id: unit },
      { side: "credit", account_code: "100", amount_minor: 5500 },
    ],
  })
  expect(
    (
      await db
        .prepare(
          "SELECT line_no, revision, project_id, item_id, received_quantity, accepted_quantity FROM purchase_lines WHERE purchase_id = ? ORDER BY line_no",
        )
        .bind(request.id)
        .all()
    ).results,
  ).toEqual([
    {
      line_no: 1,
      revision: 6,
      project_id: first.id,
      item_id: null,
      received_quantity: 1,
      accepted_quantity: 1,
    },
    {
      line_no: 2,
      revision: 6,
      project_id: first.id,
      item_id: item.id,
      received_quantity: 4,
      accepted_quantity: 4,
    },
  ])
  const warehouse = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Warehouse",
    code: null,
    status: "active",
    effective_on: "2020-01-01",
  }
  expect(await save("commerce/inventory/locations", warehouse)).toMatchObject({ status: 200 })
  const receipt = (quantity: number) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "receipt",
    location_id: warehouse.id,
    purchase_id: request.id,
    effective_on: "2026-06-12",
    reason: "Delivered",
    evidence: [],
    lines: [{ item_id: item.id, quantity, unit: "piece", unit_cost_yen: 1000 }],
  })
  const exceeding = await save("commerce/inventory/movements", receipt(5))
  expect(exceeding.status).toBe(409)
  expect(exceeding.text).toContain("inventory_purchase_quantity_exceeded")
  expect(await save("commerce/inventory/movements", receipt(4))).toMatchObject({ status: 200 })
  expect(
    (await read<{ data: Json[] }>(`commerce/inventory/movements?purchase_id=${request.id}`)).data,
  ).toHaveLength(1)
  const remove = async (path: string) =>
    (
      await call(
        path,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        {},
        "DELETE",
      )
    ).status
  // 付け替える前の版だけが指す案件も、履歴が指すので消さない。
  expect(await remove(`work/projects/${second.id}?kind=project&expected_revision=1`)).toBe(409)
  expect(await remove(`commerce/inventory/items/${item.id}?expected_revision=1`)).toBe(409)
})

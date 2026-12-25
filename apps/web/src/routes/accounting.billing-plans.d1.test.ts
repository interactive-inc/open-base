import { expect, test } from "vitest"
import {
  billed,
  billingLineOf,
  billingPlanOf,
} from "@open-base/core/accounting/billing/test/billing-plan.test-support"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"

const root = "accounting/billing-plans"
const features = "counterparty,organization,opportunity,quotation,order,contract,project,billing"

type Json = Record<string, unknown>
type Row = Json & { id: string; revision: number; lines: Json[] }
type Fields = NonNullable<Parameters<typeof billingPlanOf>[0]>
type Options = Readonly<{
  as?: "accountant" | "marker" | "reader"
  key?: string
  now?: string
  enabled?: string
}>

/**
 * 取引先を一つ登録し、予定を立てる人（accountant）、請求の予定だけを読んで記録する人（marker）、取引先と受注だけを読める人（reader）を
 * 用意する。試験の今日は、日本の2027年4月30日にする。
 */
async function setup() {
  const api = await employedApiFixture(
    "/",
    features,
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "order:read",
      "contract:read",
      "project:read",
      "project:write",
      "billing:read",
      "billing:write",
    ],
    0,
  )
  const { db, fixture } = api
  const people = {
    accountant: api.person,
    marker: fixture.people[2]!,
    reader: fixture.people[3]!,
  }
  await grantPermissions(db, people.marker.accountId, ["billing:read", "billing:write"])
  await grantPermissions(db, people.reader.accountId, ["counterparty:read", "order:read"])

  const party = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    reason: "Register",
  }
  const call = (path: string, body?: Json, options: Options = {}) =>
    api.call(
      path,
      body,
      options.key,
      options.enabled,
      undefined,
      people[options.as ?? "accountant"],
      options.now ?? "2027-04-30T03:00:00Z",
    )
  expect((await call("external/counterparties", await api.subjectOf(party))).status).toBe(200)

  const save = async (body: Json, options?: Options) => {
    const response = await call(root, body, options)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "", options?: Options) => {
    const response = await call(`${root}?${query}`, undefined, options)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Row[] }).data
  }
  const planOf = (extra: Fields = {}) =>
    billingPlanOf({ counterparty: { id: party.id, revision: 1, name: party.name }, ...extra })

  /** 受注と契約の版を、承認と原本を通さずに置く。 */
  const insert = async (
    table: "order_catalog_revisions" | "contract_catalog_revisions",
    revision: number,
    extra: Json,
    id: string = crypto.randomUUID(),
  ) => {
    await db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        api.person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({ id, expected_revision: revision - 1, ...extra }),
      )
      .run()
    return id
  }
  const orderOf = (customerId = party.id) => ({
    status: "confirmed",
    quotation_id: crypto.randomUUID(),
    agreement: {
      customer_id: customerId,
      customer_revision: 1,
      customer_name: party.name,
      currency: "JPY",
      total_minor: 1000000,
      lines: [
        {
          offering_id: crypto.randomUUID(),
          offering_name: "Website",
          quantity: 1,
          unit_minor: 1000000,
          discount_minor: 0,
        },
      ],
    },
  })
  const order = async (customerId?: string) => {
    const agreed = orderOf(customerId)
    const id = await insert("order_catalog_revisions", 1, agreed)
    return {
      basis: { type: "order" as const, id },
      cancel: () => insert("order_catalog_revisions", 2, { ...agreed, status: "cancelled" }, id),
    }
  }
  const contract = async (extra: Json = {}) => ({
    type: "contract" as const,
    id: await insert("contract_catalog_revisions", 1, {
      counterparty_id: party.id,
      counterparty_role: "customer",
      owner_employee_id: null,
      status: "active",
      ...extra,
    }),
  })
  const project = async (extra: Json = {}) => {
    const record = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      kind: "project",
      name: "Website renewal",
      customer_id: party.id,
      offering_id: null,
      owner_employee_id: api.person.employeeId,
      description: "",
      status: "active",
      starts_on: null,
      due_on: null,
      planned_minutes: null,
      remaining_minutes: null,
      work_items: [],
      ...extra,
    }
    expect((await call("work/projects", record)).status).toBe(200)
    return { type: "project" as const, id: record.id }
  }

  /** 最初の版だけの記録を消す。 */
  const remove = async (path: string) => {
    const response = await api.call(
      `${path}&expected_revision=1`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
    return { status: response.status, ...((await response.json()) as Json) }
  }

  return { ...api, party, call, save, list, planOf, order, contract, project, remove }
}

const billing = { change: { type: "billed" as const }, reason: "Sent the invoice" }
const revising = { change: { type: "revised" as const }, reason: "Changed the schedule" }

test("機能と権限の無い人には、予定の有無も中身も見せない", async () => {
  const { call, save, planOf, order, party } = await setup()
  const plan = planOf({ total_minor: 7654321 })
  expect(await save(plan)).toEqual({ status: 200, id: plan.id, revision: 1 })

  for (const enabled of ["counterparty,organization", "billing,organization"]) {
    expect((await call(root, undefined, { enabled })).status).toBe(404)
  }
  const as = "reader" as const
  expect((await call(root, undefined, { as })).status).toBe(403)
  expect((await save(planOf(), { as })).status).toBe(403)
  const text = await (
    await call(`external/counterparties?id=${party.id}&history=true`, undefined, { as })
  ).text()
  expect(text).toContain("Example Holdings")
  expect(text).not.toMatch(/7654321|billing/i)

  // 元の記録と取引先を読めない人には、使えるかどうかも答えない。
  const { basis } = await order()
  expect(await save(planOf({ basis }), { as: "marker" })).toMatchObject({
    status: 403,
    error: "counterparty_reference_forbidden",
  })
  for (const [enabled, body] of [
    ["counterparty,organization,billing", planOf({ basis })],
    ["counterparty,organization,billing", planOf({ basis: { type: "project", id: basis.id } })],
    ["counterparty,organization,billing", planOf({ basis: { type: "contract", id: basis.id } })],
  ] as const) {
    expect(await save(body, { enabled })).toMatchObject({
      status: 403,
      error: "billing_plan_basis_forbidden",
    })
  }
})

test("元の受注、案件、契約は、同じ相手との、請求できるものだけを受ける", async () => {
  const { save, planOf, order, contract, project } = await setup()
  const cancelled = await order()
  await cancelled.cancel()
  const stranger = crypto.randomUUID()
  for (const basis of [
    (await order()).basis,
    await contract(),
    await contract({ counterparty_role: "partner" }),
    // 終わった契約と完了した案件にも、最後の請求が残る。
    await contract({ status: "terminated" }),
    await project(),
    await project({ status: "completed" }),
  ]) {
    expect(await save(planOf({ basis }))).toMatchObject({ status: 200 })
  }
  for (const basis of [
    cancelled.basis,
    (await order(stranger)).basis,
    { type: "order" as const, id: stranger },
    await contract({ counterparty_id: stranger }),
    await contract({ counterparty_role: "supplier" }),
    await contract({ status: "draft" }),
    await contract({ status: "voided" }),
    { type: "contract" as const, id: stranger },
    await project({ status: "cancelled" }),
    { type: "project" as const, id: stranger },
  ]) {
    expect(await save(planOf({ basis }))).toMatchObject({
      status: 409,
      error: "billing_plan_basis_unavailable",
    })
  }
})

test("同じ元の記録の予定は、同時に届いても一つだけ残し、元の記録が無ければいくつでも受ける", async () => {
  const { save, list, planOf, order } = await setup()
  const { basis } = await order()
  const plans = [planOf({ basis }), planOf({ basis })]
  const results = await Promise.all(plans.map((plan) => save(plan)))
  expect(results.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(results.find((result) => result.status === 409)).toMatchObject({
    error: "billing_plan_basis_taken",
  })
  expect(await save(planOf({ basis }))).toMatchObject({
    status: 409,
    error: "billing_plan_basis_taken",
  })
  expect(await list(`basis_id=${basis.id}`)).toHaveLength(1)

  for (let count = 0; count < 2; count++) {
    expect(await save(planOf())).toMatchObject({ status: 200 })
  }
  expect(await list()).toHaveLength(3)
})

test("請求済みにし、請求書を取り消したら請求前に戻し、受注が取り消された後も記録し終えられる", async () => {
  const { save, list, planOf, order } = await setup()
  const { basis, cancel } = await order()
  const plan = planOf({ basis })
  expect(await save(plan)).toMatchObject({ status: 200 })
  await cancel()

  const [first, second] = [plan.lines[0]!, plan.lines[1]!]
  const sent = { ...plan, ...billing, lines: [{ ...first, ...billed }, second] }
  const as = "marker" as const
  expect(await save({ ...sent, expected_revision: 1 }, { as })).toMatchObject({ revision: 2 })
  expect(await list(`id=${plan.id}`, { as })).toMatchObject([
    {
      billed_minor: 300000,
      unscheduled_minor: 200000,
      fully_billed: false,
      lines: [{ status: "billed", billed_on: "2027-04-30", reference: "INV-001" }, {}],
    },
  ])
  for (const [extra, error] of [
    [
      { ...revising, lines: [{ ...first, ...billed, amount_minor: 1 }, second] },
      "billing_plan_billed_line_fixed",
    ],
    [{ ...revising, lines: plan.lines }, "billing_plan_billed_line_fixed"],
    [{ ...revising, total_minor: 700000 }, "billing_plan_total_exceeded"],
    [{ ...revising, lines: [sent.lines[0]!] }, "billing_plan_line_missing"],
    [{ ...revising, basis: null }, "billing_plan_origin_fixed"],
    [{ ...billing, total_minor: 2000000 }, "invalid_billing_plan_transition"],
  ] as const) {
    expect(await save({ ...sent, expected_revision: 2, ...extra })).toMatchObject({
      status: 409,
      error,
    })
  }

  const reopened = { ...plan, change: { type: "reopened" as const }, reason: "Voided" }
  expect(await save({ ...reopened, expected_revision: 2 }, { as })).toMatchObject({ revision: 3 })
  const smaller = [
    { ...first, amount_minor: 1000000 },
    { ...second, status: "cancelled" as const },
  ]
  expect(await save({ ...plan, ...revising, expected_revision: 3, lines: smaller })).toMatchObject({
    revision: 4,
  })
  expect(
    await save({
      ...plan,
      ...billing,
      expected_revision: 4,
      lines: [{ ...smaller[0]!, ...billed }, smaller[1]!],
    }),
  ).toMatchObject({ revision: 5 })
  expect(await list(`id=${plan.id}`)).toMatchObject([
    { billed_minor: 1000000, unscheduled_minor: 0, fully_billed: true },
  ])
  expect(await list(`id=${plan.id}&history=true`)).toMatchObject([
    { revision: 5, change: { type: "billed" }, reason: "Sent the invoice" },
    { revision: 4 },
    { revision: 3, change: { type: "reopened" }, billed_minor: 0 },
    { revision: 2 },
    { revision: 1 },
  ])
})

test("請求した日は、会社の今日より後にできない", async () => {
  const { save, planOf } = await setup()
  const plan = planOf({
    lines: [billingLineOf(1, { ...billed, billed_on: "2027-05-01" })],
  })
  // 日本の5月1日は、UTCの4月30日15時に始まる。
  expect(await save(plan, { now: "2027-04-30T14:59:59Z" })).toMatchObject({
    status: 409,
    error: "billing_plan_billed_in_future",
  })
  expect(await save(plan, { now: "2027-04-30T15:00:00Z" })).toMatchObject({ status: 200 })
})

test("相手の名前は、予定を立てるときと替えるときだけ最新かを確かめる", async () => {
  const { call, save, planOf, party, subjectOf } = await setup()
  for (const extra of [{ revision: 2 }, { name: "Other" }, { id: crypto.randomUUID() }]) {
    const counterparty = { id: party.id, revision: 1, name: party.name, ...extra }
    expect(await save(planOf({ counterparty }))).toMatchObject({
      status: 409,
      error: "billing_plan_counterparty_outdated",
    })
  }
  const plan = planOf()
  expect(await save(plan)).toMatchObject({ status: 200 })
  const renamed = {
    ...(await subjectOf(party)),
    expected_revision: 1,
    name: "Example Group",
    status: "inactive",
  }
  expect((await call("external/counterparties", renamed)).status).toBe(200)
  // 名前が変わり、取引を止めた相手にも、残りの請求を直せる。
  const next = { ...plan, ...revising, expected_revision: 1, total_minor: 800000 }
  expect(await save(next)).toMatchObject({ revision: 2 })
  const latest = { id: party.id, revision: 2, name: "Example Group" }
  expect(
    await save({ ...next, expected_revision: 2, counterparty: { ...latest, name: "Other" } }),
  ).toMatchObject({ status: 409, error: "billing_plan_counterparty_outdated" })
  expect(await save({ ...next, expected_revision: 2, counterparty: latest })).toMatchObject({
    revision: 3,
  })
})

test("再送は保存済みの版を返し、重なった訂正は一つだけ残し、形の誤りは400で断る", async () => {
  const { call, save, list, planOf } = await setup()
  const plan = planOf()
  const key = crypto.randomUUID()
  for (let count = 0; count < 2; count++) {
    expect(await save(plan, { key })).toEqual({ status: 200, id: plan.id, revision: 1 })
  }
  expect(await save({ ...plan, total_minor: 800001 }, { key })).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })

  const edits = await Promise.all(
    [900000, 950000].map((total_minor) =>
      save({ ...plan, ...revising, expected_revision: 1, total_minor }),
    ),
  )
  expect(edits.map((edit) => edit.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(edits.find((edit) => edit.status === 409)).toMatchObject({
    error: "billing_plan_revision_conflict",
  })
  expect(await list(`id=${plan.id}&history=true`)).toHaveLength(2)

  for (const extra of [
    { lines: [billingLineOf(1), billingLineOf(1)] },
    { lines: [billingLineOf(1, { due_on: "2027-04-01" })] },
    { lines: [billingLineOf(1, { reference: "INV-001" })] },
    { reason: " " },
    { status: "planned" },
  ]) {
    expect((await call(root, { ...planOf(), ...extra })).status).toBe(400)
  }
  expect((await call(root, planOf(), { key: "not-a-uuid" })).status).toBe(400)
  expect((await call(`${root}?billing_by=2027`)).status).toBe(400)
  expect((await call(`${root}?history=true`)).status).toBe(400)
})

test("長い取引の1200回を一つの予定に置き、請求する日で引ける", async () => {
  const { save, list, planOf } = await setup()
  const lines = Array.from({ length: 1200 }, (_, index) =>
    billingLineOf(index + 1, {
      billing_on: `${2027 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-28`,
      due_on: null,
      amount_minor: 1000,
    }),
  )
  const plan = planOf({ total_minor: 1200000, lines })
  expect(await save(plan)).toMatchObject({ status: 200 })
  expect(await list("billing_by=2027-01-27")).toEqual([])
  const [found] = await list("billing_by=2027-01-28")
  expect(found).toMatchObject({ id: plan.id, unscheduled_minor: 0 })
  expect(found!.lines).toHaveLength(1200)
})

test("監査には識別子と版だけを残し、残せなければ予定を返さない", async () => {
  const { db, call, save, list, planOf } = await setup()
  const plan = planOf({ total_minor: 7654321, reason: "Secret grounds" })
  expect(await save(plan)).toMatchObject({ status: 200 })
  expect(await list("search=website")).toHaveLength(1)
  const events = (
    await db
      .prepare(
        "SELECT action, action || coalesce(target_id,'') || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'billing_plan.%' ORDER BY rowid",
      )
      .all<{ action: string; detail: string }>()
  ).results
  expect(events.map((event) => event.action)).toEqual([
    "billing_plan.record.saved",
    "billing_plan.records.read",
  ])
  expect(events.at(-1)!.detail).toContain(plan.id)
  expect(events.map((event) => event.detail).join()).not.toMatch(/7654321|website|secret|example/i)

  await db
    .prepare(
      "CREATE TRIGGER block_billing_plan_audit BEFORE INSERT ON system_audit_events WHEN NEW.action LIKE 'billing_plan.%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const response = await call(root)
  expect(response.status).toBe(503)
  expect(await response.text()).not.toMatch(/7654321|website/i)
  expect((await save(planOf())).status).not.toBe(200)
  expect(
    await db.prepare("SELECT count(*) AS count FROM billing_plan_revisions").first("count"),
  ).toBe(1)
})

test("請求の予定が指す取引先と案件は消さない", async () => {
  const { remove, save, planOf, project, party } = await setup()
  const basis = await project()
  const other = await project()
  expect(await save(planOf({ basis }))).toMatchObject({ status: 200 })
  expect(await remove(`work/projects/${basis.id}?kind=project`)).toMatchObject({
    status: 409,
    error: "client_project_referenced",
  })
  expect(await remove(`work/projects/${other.id}?kind=project`)).toMatchObject({ status: 200 })
  expect(await remove(`external/counterparties/${party.id}?`)).toMatchObject({
    status: 409,
    error: "counterparty_referenced",
  })
})

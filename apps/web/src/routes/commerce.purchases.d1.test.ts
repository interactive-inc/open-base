import { expect, test } from "vitest"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

const path = "commerce/purchases"
const procedure = "purchase_review@1"

async function setup(
  permissions: string[] = ["counterparty:read"],
  settings: { PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT?: string } = {},
) {
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,contract,purchase",
    ["counterparty:write", "organization:read", "purchase:read", "purchase:write", ...permissions],
    0,
    settings,
  )
  return api
}

const expectRefusal = async (response: Response, status: number, code: string) => {
  expect(response.status).toBe(status)
  expect(await response.text()).toContain(code)
}

const supplier = {
  id: crypto.randomUUID(),
  name: "Example Supplier",
  status: "active",
  relationships: [{ role: "supplier", starts_on: null, ends_on: null }],
  expected_revision: 0,
  reason: "Register",
}
const request = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Website build",
  purpose: "Renew the company website",
  counterparty_id: supplier.id,
  counterparty_revision: 1,
  counterparty_name: supplier.name,
  contract: null as unknown,
  kind: "program",
  currency: "JPY",
  lines: [
    { description: "Build", quantity: 1, unit: null, unit_minor: 500000, amount_minor: 500000 },
  ],
  total_minor: 500000,
  scale: {
    self_capital_yen: 20_000_000,
    self_employees: 30,
    supplier_capital_yen: 5_000_000,
    supplier_employees: 4,
    supplier_declared_on: "2026-05-01",
    supplier_declaration: "Written declaration",
  },
  notice: null as unknown,
  receipts: [] as unknown[],
  inspections: [] as unknown[],
  nonconformities: [] as unknown[],
  negotiations: [] as unknown[],
  payment: null as unknown,
  status: "requested",
  change: { type: "requested" } as Record<string, unknown>,
  reason: "Need a new website",
}
const notice = {
  ordered_on: "2026-06-01",
  buyer_name: "Example Buyer",
  delivery_due_on: "2026-06-30",
  delivery_place: "Online delivery",
  inspects: true,
  inspection_due_on: "2026-07-10",
  payment_due_on: "2026-07-31",
  payment_method: "bank_transfer",
  payment_note: null,
  pending: [],
  delivery: "electronic",
  notified_on: "2026-06-01",
}

const freelanceScale = {
  ...request.scale,
  self_capital_yen: 1_000_000,
  self_employees: 0,
  supplier_capital_yen: null,
  supplier_employees: 0,
  freelance: {
    self: {
      form: "corporation",
      officers: 2,
      uses_employees: false,
      evidence_revision: "registry-v1",
    },
    supplier: {
      form: "individual",
      officers: 0,
      uses_employees: false,
      evidence_revision: "declaration-v1",
    },
  },
}

const contract = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Master agreement",
  reference: null,
  counterparty_id: supplier.id,
  counterparty_revision: 1,
  counterparty_name: supplier.name,
  counterparty_role: "supplier",
  owner_employee_id: null,
  kind: "master",
  consumer: false,
  formation: "electronic",
  concluded_on: "2020-01-01",
  starts_on: "2020-01-01",
  ends_on: null,
  renewal: { type: "none" },
  termination_notice_days: null,
  pricing: { method: "none" },
  pricing_note: null,
  obligations: [],
  terms: "Common terms for orders",
  documents: [],
  status: "active",
  termination: null,
  change: { type: "concluded" },
  reason: "Signed",
}
const terminated = {
  ...contract,
  expected_revision: 1,
  status: "terminated",
  termination: { notified_on: "2020-02-01", terminated_on: "2020-03-01", initiated_by: "mutual" },
  change: { type: "terminated" },
  reason: "Ended",
}

type Listed = {
  id: string
  revision: number
  status: string
  approval_payload: Record<string, unknown> | null
  payment_deadline_on: string | null
  notice_digest: string | null
}

async function listed(call: Awaited<ReturnType<typeof setup>>["call"], query: string) {
  const body: { data: Listed[] } = await (await call(path + query)).json()
  return body.data
}

test("依頼は機能、購買と取引先の権限、仕入先の役割と版を確かめ、同じ冪等キーの再送を一度にまとめる", async () => {
  const { subjectOf, call, grant } = await employedApiFixture(
    "/",
    "counterparty,organization,purchase",
    ["counterparty:write", "organization:read", "purchase:read", "purchase:write"],
    0,
  )
  expect((await call(path, undefined, undefined, "counterparty")).status).toBe(404)
  expect((await call(path, undefined, undefined, "purchase")).status).toBe(404)
  const customer = {
    ...supplier,
    id: crypto.randomUUID(),
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
  }
  for (const party of [supplier, customer]) {
    expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  }
  expect((await call(path, request)).status).toBe(403)
  await grant("counterparty:read").run()
  for (const invalid of [
    { counterparty_id: customer.id },
    { counterparty_revision: 2 },
    { counterparty_name: "Other" },
    { counterparty_id: crypto.randomUUID() },
  ]) {
    expect((await call(path, { ...request, ...invalid })).status).toBe(409)
  }
  for (const invalid of [
    { total_minor: 1 },
    { status: "ordered" },
    { notice: { ...notice, payment_method: "promissory_note" } },
    { inspections: [{ inspected_on: "2026-06-02", result: "accepted", note: null }] },
  ]) {
    expect((await call(path, { ...request, ...invalid })).status).toBe(400)
  }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(path, request, key)).json()).toEqual({ id: request.id, revision: 1 })
  }
  expect((await call(path, { ...request, name: "Other" }, key)).status).toBe(409)
  expect((await call(path, request)).status).toBe(409)
  const withContract = {
    ...request,
    id: crypto.randomUUID(),
    contract: { id: crypto.randomUUID(), revision: 1 },
  }
  expect((await call(path, withContract)).status).toBe(403)
  const saved = await (await call(path + "?id=" + request.id)).json()
  expect(saved).toMatchObject({ data: [{ id: request.id, revision: 1, status: "requested" }] })
})

test("自社調査の人数が変わっても発注先の申告値と申告日を再現できる", async () => {
  const { call, fixture, subjectOf } = await setup(["counterparty:read", "organization:write"])
  const organization = {
    id: supplier.id,
    expected_revision: 0,
    name: supplier.name,
    aliases: [],
    corporate_number: null,
    status: "active",
    employee_count: 30,
    reason: "Register",
  }
  expect((await call("external/organizations", organization)).status).toBe(200)
  expect((await call("external/counterparties", await subjectOf(supplier))).status).toBe(200)
  const review = await prepareReview(fixture, call, "purchase_review")
  const scale = { ...request.scale, supplier_employees: 100 }
  const draft = { ...request, scale }
  expect((await call(path, draft)).status).toBe(200)
  const [saved] = await listed(call, "?id=" + draft.id)
  const application = await review.submit(saved!.approval_payload!)
  await review.approve(application, 1)
  await review.approve(application, 2)
  const order = {
    ...draft,
    expected_revision: 1,
    status: "ordered",
    notice,
    change: { type: "ordered", application_number: application.id },
  }
  expect((await call(path, order, undefined, undefined, procedure)).status).toBe(200)
  expect(
    (
      await call("external/organizations", {
        ...organization,
        expected_revision: 1,
        employee_count: 50,
      })
    ).status,
  ).toBe(200)
  expect(await listed(call, "?id=" + draft.id)).toMatchObject([
    { status: "ordered", scale, revision: 2 },
  ])
})

test("発注時と訂正時に無雇用法人の役員数を検査し、当時の申告と規則を残す", async () => {
  const { call, fixture, subjectOf } = await setup()
  expect((await call("external/counterparties", await subjectOf(supplier))).status).toBe(200)
  const review = await prepareReview(fixture, call, "purchase_review")
  const draft = { ...request, kind: "service" }
  const key = crypto.randomUUID()
  expect((await call(path, draft, key)).status).toBe(200)
  const [saved] = await listed(call, "?id=" + draft.id)
  const application = await review.submit(saved!.approval_payload!)
  await review.approve(application, 1)
  await review.approve(application, 2)
  const order = {
    ...draft,
    expected_revision: 1,
    scale: freelanceScale,
    status: "ordered",
    change: { type: "ordered", application_number: application.id },
    notice: { ...notice, payment_due_on: "2026-08-28" },
  }
  const save = (body: unknown) => call(path, body, undefined, undefined, procedure)
  await expectRefusal(
    await save({ ...order, notice: { ...notice, delivery_place: null } }),
    409,
    "purchase_notice_incomplete",
  )
  await expectRefusal(
    await save({ ...order, notice: { ...notice, payment_due_on: "2026-09-30" } }),
    409,
    "purchase_payment_due_exceeds_limit",
  )
  expect((await save(order)).status).toBe(200)
  expect(await (await call(path, draft, key)).json()).toEqual({ id: draft.id, revision: 1 })
  const correction = {
    ...order,
    expected_revision: 2,
    change: { type: "corrected" },
    reason: "Correct count",
    notice: { ...notice, payment_due_on: "2026-08-29" },
  }
  await expectRefusal(await save(correction), 409, "purchase_payment_due_exceeds_limit")
  const solo = {
    ...freelanceScale,
    freelance: {
      ...freelanceScale.freelance,
      self: { ...freelanceScale.freelance.self, officers: 1, evidence_revision: "registry-v2" },
    },
  }
  expect((await save({ ...correction, scale: solo })).status).toBe(200)
  await expectRefusal(
    await save({ ...correction, expected_revision: 3 }),
    409,
    "purchase_payment_due_exceeds_limit",
  )
  expect(await listed(call, "?id=" + draft.id + "&history=true")).toMatchObject([
    { scale: solo, rule: { freelance_act: true, payment_limit_days: null } },
    {
      scale: freelanceScale,
      rule: { freelance_act: true, payment_limit_days: 60 },
      approval: { application_number: application.id },
    },
    { status: "requested" },
  ])
})

test("承認を受けた依頼の版だけを発注にし、承認の後に依頼を変えたら発注できない", async () => {
  const { subjectOf, call, fixture, db } = await setup([
    "counterparty:read",
    "application_template:manage",
  ])
  expect((await call("external/counterparties", await subjectOf(supplier))).status).toBe(200)
  const { submit, approve } = await prepareReview(fixture, call, "purchase_review")
  const templatePath = "company/application-templates/purchase_review"
  const put = (url: string, body: unknown) =>
    call(url, body, undefined, undefined, undefined, undefined, undefined, {}, "PUT")
  const workflowPath = templatePath + "/workflow"
  const flow: { workflow: { steps: object[] }; revision: number } = await (
    await call(workflowPath)
  ).json()
  const configured = await put(workflowPath, {
    ...flow.workflow,
    steps: flow.workflow.steps.map((step) => ({ ...step, name: "Confirm purchase" })),
    expected_revision: flow.revision,
  })
  expect(configured.status).toBe(200)
  const form: { schema_json: unknown; revision: number } = await (await call(templatePath)).json()
  expect(await configured.json()).toMatchObject({ procedure_revision: form.revision })
  const renamed = await put(templatePath, {
    name: "Revised",
    category: "review",
    schema_json: form.schema_json,
  })
  expect(renamed.status).toBe(200)
  const template: { code: string; revision: number } = await (await call(templatePath)).json()
  expect(template.revision).toBe(form.revision + 1)
  expect(await renamed.json()).toMatchObject({ revision: template.revision })
  const settingFromTemplate = `${template.code}@${template.revision}`

  expect((await call(path, request)).status).toBe(200)
  const [current] = await listed(call, "?id=" + request.id)
  const payload = current!.approval_payload!
  expect(payload).toMatchObject({
    purchase_id: request.id,
    purchase_revision: 1,
    total_minor: 500000,
  })
  const application = await submit(payload)
  const order = {
    ...request,
    expected_revision: 1,
    notice,
    status: "ordered",
    change: { type: "ordered", application_number: application.id },
    reason: "Approved",
  }
  const save = (
    body: unknown,
    key = crypto.randomUUID(),
    setting: string | undefined = settingFromTemplate,
  ) => call(path, body, key, undefined, setting)
  expect((await save(order, undefined, "")).status).toBe(503)
  expect((await save(order)).status).toBe(409)
  await approve(application, 1)
  expect((await save(order)).status).toBe(409)
  await approve(application, 2)
  expect((await save(order, undefined, `${template.code}@${form.revision}`)).status).toBe(409)
  const late = { ...order, notice: { ...notice, payment_due_on: "2026-08-29" } }
  const rejected = await save(late)
  expect(rejected.status).toBe(409)
  expect(await rejected.text()).toContain("purchase_payment_due_exceeds_limit")
  const incomplete = { ...order, notice: { ...notice, delivery_place: null } }
  expect((await save(incomplete)).status).toBe(409)
  const other = { ...request, id: crypto.randomUUID() }
  expect((await call(path, other)).status).toBe(200)
  expect(
    (
      await save({
        ...order,
        id: other.id,
        change: { type: "ordered", application_number: application.id },
      })
    ).status,
  ).toBe(409)
  const revised = { ...other, expected_revision: 1, name: "Changed", change: { type: "revised" } }
  const [otherListed] = await listed(call, "?id=" + other.id)
  const otherApplication = await submit(otherListed!.approval_payload!)
  await approve(otherApplication, 1)
  await approve(otherApplication, 2)
  expect((await call(path, revised)).status).toBe(200)
  expect(
    (
      await save({
        ...order,
        id: other.id,
        expected_revision: 2,
        name: "Changed",
        change: { type: "ordered", application_number: otherApplication.id },
      })
    ).status,
  ).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await save(order, key)).json()).toEqual({ id: request.id, revision: 2 })
  }
  const [placed] = await listed(call, "?id=" + request.id)
  expect(placed).toMatchObject({
    status: "ordered",
    approval_payload: null,
    payment_deadline_on: "2026-07-31",
  })
  expect(placed!.notice_digest).toMatch(/^[a-f0-9]{64}$/)
  const audits = await db
    .prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='purchase.record.saved' AND target_id=?",
    )
    .bind(request.id)
    .first<number>("n")
  expect(audits).toBe(2)
})

test("受領、検査、協議、支払いを版として足し、支払期日の近い発注と過ぎた発注を一覧する", async () => {
  const { subjectOf, call, fixture } = await setup()
  expect((await call("external/counterparties", await subjectOf(supplier))).status).toBe(200)
  const { submit, approve } = await prepareReview(fixture, call, "purchase_review")
  const place = async (id: string, payment_due_on: string) => {
    expect((await call(path, { ...request, id })).status).toBe(200)
    const [item] = await listed(call, "?id=" + id)
    const application = await submit(item!.approval_payload!)
    await approve(application, 1)
    await approve(application, 2)
    const order = {
      ...request,
      id,
      expected_revision: 1,
      notice: { ...notice, payment_due_on },
      status: "ordered",
      change: { type: "ordered", application_number: application.id },
      reason: "Approved",
    }
    expect((await call(path, order, undefined, undefined, procedure)).status).toBe(200)
    return order
  }
  const first = await place(crypto.randomUUID(), "2026-07-31")
  const second = await place(crypto.randomUUID(), "2026-08-20")
  const due = async (date: string) =>
    (await listed(call, "?due_by=" + date)).map((item) => item.id).sort()
  expect(await due("2026-07-31")).toEqual([first.id])
  expect(await due("2026-08-31")).toEqual([first.id, second.id].sort())
  const receipts = [{ received_on: "2026-06-10", note: null }]
  const received = {
    ...second,
    expected_revision: 2,
    status: "received",
    receipts,
    change: { type: "received" },
    reason: "Delivered",
  }
  expect((await call(path, received)).status).toBe(409)
  const advanced = { ...received, notice: { ...second.notice, payment_due_on: "2026-08-08" } }
  const results = await Promise.all([call(path, advanced), call(path, advanced)])
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await due("2026-08-08")).toEqual([first.id, second.id].sort())
  const inspected = {
    ...advanced,
    expected_revision: 3,
    status: "redo",
    inspections: [{ inspected_on: "2026-06-12", result: "rejected", note: "Broken links" }],
    change: { type: "inspected" },
    reason: "Rejected",
  }
  expect((await call(path, inspected)).status).toBe(200)
  const negotiation = { requested_on: "2026-06-13", request: "Costs rose" }
  const asked = {
    ...inspected,
    expected_revision: 4,
    negotiations: [{ ...negotiation, responded_on: null, response: null, outcome: null }],
    change: { type: "negotiation_requested" },
    reason: "Supplier asked",
  }
  expect((await call(path, asked)).status).toBe(200)
  const answered = {
    ...asked,
    expected_revision: 5,
    negotiations: [
      { ...negotiation, responded_on: "2026-06-14", response: "Keep price", outcome: "declined" },
    ],
    change: { type: "negotiation_responded" },
    reason: "Replied",
  }
  expect((await call(path, answered)).status).toBe(200)
  const paid = {
    ...answered,
    expected_revision: 6,
    payment: { paid_on: "2026-08-07", amount_minor: 500000, method: "bank_transfer", note: null },
    change: { type: "paid" },
    reason: "Paid",
  }
  expect(
    (
      await call(path, {
        ...paid,
        payment: { ...paid.payment, method: "promissory_note" },
      })
    ).status,
  ).toBe(400)
  expect((await call(path, paid)).status).toBe(200)
  expect(await due("2026-12-31")).toEqual([first.id])
  const cancelled = {
    ...first,
    expected_revision: 2,
    status: "cancelled",
    change: { type: "cancelled" },
    reason: "No longer needed",
  }
  expect(
    (
      await call(path, {
        ...paid,
        expected_revision: 7,
        status: "cancelled",
        change: { type: "cancelled" },
      })
    ).status,
  ).toBe(400)
  expect((await call(path, cancelled)).status).toBe(200)
  expect(await due("2026-12-31")).toEqual([])
  expect((await call(path, { ...cancelled, expected_revision: 3, reason: "Again" })).status).toBe(
    409,
  )
  const split = await place(crypto.randomUUID(), "2026-07-31")
  const firstPart = {
    paid_on: "2026-07-01",
    amount_minor: 200000,
    method: "bank_transfer",
    note: null,
  }
  const partial = {
    ...split,
    expected_revision: 2,
    change: { type: "paid" },
    payment: { ...firstPart, parts: [firstPart] },
  }
  expect((await call(path, partial)).status).toBe(200)
  expect(await due("2026-12-31")).toEqual([split.id])
  const lastPart = { ...firstPart, paid_on: "2026-07-30", amount_minor: 300000 }
  const settle = {
    ...partial,
    expected_revision: 3,
    payment: { ...lastPart, amount_minor: 500000, parts: [firstPart, lastPart] },
  }
  expect(
    (await call(path, { ...settle, payment: { ...settle.payment, amount_minor: 499999 } })).status,
  ).toBe(400)
  expect(
    (
      await call(path, {
        ...settle,
        payment: { ...settle.payment, parts: [{ ...firstPart, note: "edited" }, lastPart] },
      })
    ).status,
  ).toBe(409)
  expect((await call(path, settle)).status).toBe(200)
  expect(await due("2026-12-31")).toEqual([])
  const history = await listed(call, "?id=" + second.id + "&history=true")
  expect(history.map((item) => item.revision)).toEqual([7, 6, 5, 4, 3, 2, 1])
  expect((await call(path + "?id=" + second.id + "&history=true&due_by=2026-12-31")).status).toBe(
    400,
  )
})

test("契約を参照する依頼は、契約の権限と、同じ取引先との有効な契約の版を確かめる", async () => {
  const { subjectOf, call } = await setup(["counterparty:read", "contract:read", "contract:write"])
  expect((await call("external/counterparties", await subjectOf(supplier))).status).toBe(200)
  const other = { ...supplier, id: crypto.randomUUID(), name: "Other Supplier" }
  expect((await call("external/counterparties", await subjectOf(other))).status).toBe(200)
  expect((await call("commerce/contracts", contract)).status).toBe(200)
  const reference = { id: contract.id, revision: 1 }
  const linked = { ...request, id: crypto.randomUUID(), contract: reference }
  expect((await call(path, linked, undefined, "counterparty,organization,purchase")).status).toBe(
    403,
  )
  expect((await call(path, { ...linked, contract: { ...reference, revision: 2 } })).status).toBe(
    409,
  )
  expect(
    (
      await call(path, {
        ...linked,
        counterparty_id: other.id,
        counterparty_name: other.name,
      })
    ).status,
  ).toBe(409)
  // 締結前の契約は断り、締結した後も、合意していない締結前の版は指せない。
  const draft = {
    ...contract,
    id: crypto.randomUUID(),
    concluded_on: null,
    status: "draft",
    change: { type: "drafted" },
  }
  expect((await call("commerce/contracts", draft)).status).toBe(200)
  const early = { ...linked, contract: { id: draft.id, revision: 1 } }
  const refused = await call(path, early)
  expect(refused.status).toBe(409)
  expect(await refused.text()).toContain("purchase_contract_unavailable")
  const signed = { ...contract, id: draft.id, expected_revision: 1 }
  expect((await call("commerce/contracts", signed)).status).toBe(200)
  expect((await call(path, early)).status).toBe(409)
  const agreed = { ...early, id: crypto.randomUUID(), contract: { id: draft.id, revision: 2 } }
  expect((await call(path, agreed)).status).toBe(200)

  expect((await call(path, linked)).status).toBe(200)
  // 契約は、会社の時間帯で終わりの日が過ぎるまで指せる。
  const ending = { ...contract, id: crypto.randomUUID(), ends_on: "2099-03-31" }
  expect((await call("commerce/contracts", ending)).status).toBe(200)
  const requestAt = (now: string) => {
    const dated = { ...request, id: crypto.randomUUID(), contract: { id: ending.id, revision: 1 } }
    return call(path, dated, undefined, undefined, undefined, undefined, now)
  }
  expect((await requestAt("2099-03-31T14:59:59.999Z")).status).toBe(200)
  expect((await requestAt("2099-03-31T15:00:00.000Z")).status).toBe(409)
  expect((await call("commerce/contracts", terminated)).status).toBe(200)
  expect(
    (
      await call(path, {
        ...linked,
        expected_revision: 1,
        name: "Changed",
        change: { type: "revised" },
      })
    ).status,
  ).toBe(409)
})

test("承認を省く設定があるときだけ、契約で決めた額の中の依頼を申請番号なしで発注にし、契約と依頼の総額を残す", async () => {
  const settings: { PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT?: string } = {}
  const { subjectOf, call, fixture, db } = await setup(
    ["counterparty:read", "contract:read", "contract:write"],
    settings,
  )
  const roles = ["supplier", "customer"].map((role) => ({ role, starts_on: null, ends_on: null }))
  const registered = await subjectOf({ ...supplier, relationships: roles })
  expect((await call("external/counterparties", registered)).status).toBe(200)
  /** 依頼の総額と同じ月額。 */
  const pricing = {
    method: "recurring",
    currency: "JPY",
    amount_minor: request.total_minor,
    interval: "monthly",
  }
  /** 月額の契約を、一部だけ変えて登録し、その識別子と版を返す。 */
  const agree = async (patch: object = {}) => {
    const agreed = { ...contract, id: crypto.randomUUID(), pricing, ...patch }
    expect((await call("commerce/contracts", agreed)).status).toBe(200)
    return { id: agreed.id, revision: 1 }
  }
  const reference = await agree()
  /** 契約の一版目の金額を、二版目で変える。返すのは一版目のまま。 */
  const reprice = async (agreed: typeof reference, repriced: object) => {
    const amended = {
      ...contract,
      id: agreed.id,
      expected_revision: agreed.revision,
      pricing: repriced,
      change: { type: "amended", agreed_on: "2026-06-01", effective_on: "2026-06-01" },
    }
    expect((await call("commerce/contracts", amended)).status).toBe(200)
    return agreed
  }
  /** 依頼を一つ記録し、承認を受けずに発注にする版を返す。 */
  const requestUnder = async (linked: typeof reference | null) => {
    const recorded = { ...request, id: crypto.randomUUID(), contract: linked }
    expect((await call(path, recorded)).status).toBe(200)
    return {
      ...recorded,
      expected_revision: 1,
      notice,
      status: "ordered",
      change: { type: "ordered", application_number: null as number | null },
      reason: "Monthly order",
    }
  }
  const order = await requestUnder(reference)

  await expectRefusal(await call(path, order), 409, "purchase_approval_required")
  settings.PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT = "false"
  await expectRefusal(await call(path, order), 409, "purchase_approval_required")
  settings.PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT = "yes"
  await expectRefusal(await call(path, order), 503, "purchase_approval_waiver_setting_invalid")
  settings.PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT = "true"

  // 契約で決めた額の中と言えない依頼には、承認が要る。上から、契約が無い、額を決めていない、単価だけを決めた、総額より小さい、通貨が違う、
  // こちらが売る側、指す版の後で額を下げた、指す版では額を決めていなかった。
  const unpriced = { pricing: { method: "none" } }
  const smaller = { ...pricing, amount_minor: request.total_minor - 1 }
  for (const linked of [
    null,
    await agree(unpriced),
    await agree({
      pricing: { method: "unit", currency: "JPY", unit_minor: 500000, unit: "month" },
    }),
    await agree({ pricing: smaller }),
    await agree({ pricing: { ...pricing, currency: "USD" } }),
    await agree({ counterparty_role: "customer" }),
    await reprice(await agree(), smaller),
    await reprice(await agree(unpriced), pricing),
  ]) {
    await expectRefusal(
      await call(path, await requestUnder(linked)),
      409,
      "purchase_approval_required",
    )
  }
  const project = await agree({
    pricing: { method: "fixed", currency: "JPY", amount_minor: request.total_minor + 1 },
  })
  expect((await call(path, await requestUnder(project))).status).toBe(200)
  // 申請番号を書いた発注は、契約で決めた額の中でも承認を確かめる。
  const numbered = { ...order, change: { type: "ordered", application_number: 1 } }
  await expectRefusal(await call(path, numbered), 503, "purchase_approval_unavailable")
  await expectRefusal(
    await call(path, numbered, undefined, undefined, procedure),
    409,
    "purchase_approval_invalid",
  )
  await expectRefusal(
    await call(path, {
      ...order,
      scale: freelanceScale,
      notice: { ...notice, payment_due_on: "2026-08-29" },
    }),
    409,
    "purchase_payment_due_exceeds_limit",
  )
  // 承認を省いても、購買の権限と、支払期日の上限は変わらない。
  const outsider = fixture.people[1]!
  expect((await call(path, order, undefined, undefined, undefined, outsider)).status).toBe(403)
  await expectRefusal(
    await call(path, { ...order, notice: { ...notice, payment_due_on: "2026-08-29" } }),
    409,
    "purchase_payment_due_exceeds_limit",
  )

  const key = crypto.randomUUID()
  expect((await call(path, order, key)).status).toBe(200)
  expect(await (await call(path, order, key)).json()).toEqual({ id: order.id, revision: 2 })
  await expectRefusal(
    await call(path, { ...order, reason: "Other" }, key),
    409,
    "idempotency_key_reused",
  )
  // 同じ月の枠は使い切った。前月分は別枠だが、同じ依頼の同時発注は一つだけ通る。
  const repeated = await requestUnder(reference)
  await expectRefusal(await call(path, repeated), 409, "purchase_approval_required")
  const next = { ...repeated, notice: { ...notice, ordered_on: "2026-05-31" } }
  const rivals = await Promise.all([call(path, next), call(path, next)])
  expect(rivals.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  // 統制の記録では、承認を照合したことにしない。
  const controls = await db
    .prepare(
      "SELECT DISTINCT approval FROM system_operation_controls WHERE operation='POST /commerce/purchases' AND phase='completed'",
    )
    .all()
  expect(controls.results).toEqual([{ approval: "not_verified" }])

  // 設定を戻した後も記録を続けられ、変更は依頼の総額を超えられず、発注の根拠の契約はどの版でも読める。
  delete settings.PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT
  const amend = (unit_minor: number) =>
    call(path, {
      ...order,
      expected_revision: 2,
      lines: [{ ...order.lines[0]!, unit_minor, amount_minor: unit_minor }],
      total_minor: unit_minor,
      change: { type: "amended", agreed_on: "2026-06-02" },
    })
  await expectRefusal(await amend(500001), 409, "invalid_purchase_transition")
  expect((await amend(400000)).status).toBe(200)
  const history: { data: object[] } = await (
    await call(path + "?id=" + order.id + "&history=true")
  ).json()
  const waived = { application_number: null, request_revision: 1, total_minor: 500000 }
  expect(history.data).toMatchObject([
    { status: "ordered", total_minor: 400000, contract: reference, approval: waived },
    { status: "ordered", total_minor: 500000, contract: reference, approval: waived },
    { status: "requested", contract: reference, approval: null },
  ])

  // 契約が終わると、終わる前に依頼した分も発注できない。
  settings.PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT = "true"
  const late = await requestUnder(reference)
  const ended = { ...terminated, id: reference.id, pricing }
  expect((await call("commerce/contracts", ended)).status).toBe(200)
  await expectRefusal(await call(path, late), 409, "purchase_contract_unavailable")
})

test("宛先は人物の台帳を読める人だけが入れ、読めない人も受領を記録でき、宛先になった人物は消せない", async () => {
  const { subjectOf, call, grant, fixture } = await employedApiFixture(
    "/",
    "counterparty,organization,person,purchase",
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "person:write",
      "purchase:read",
      "purchase:write",
    ],
    0,
  )
  const answer = async (target: string, body: unknown, enabled?: string) => {
    const response = await call(target, body, undefined, enabled, procedure)
    return { status: response.status, ...((await response.json()) as Record<string, unknown>) }
  }
  expect(await answer("external/counterparties", await subjectOf(supplier))).toMatchObject({
    status: 200,
  })
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
  }
  const addressed = { ...request, id: crypto.randomUUID(), recipient_person_id: person.id }
  const forbidden = { status: 403, error: "person_reference_forbidden" }
  const withoutPeople = "counterparty,organization,purchase"
  expect(await answer(path, addressed)).toMatchObject(forbidden)
  await grant("person:read").run()
  expect(await answer(path, addressed, withoutPeople)).toMatchObject(forbidden)
  expect(await answer(path, addressed)).toMatchObject({
    status: 409,
    error: "purchase_recipient_unavailable",
  })
  expect(await answer("external/people", person)).toMatchObject({ status: 200 })
  expect(await answer(path, addressed)).toMatchObject({ status: 200, revision: 1 })

  const { submit, approve } = await prepareReview(fixture, call, "purchase_review")
  const [current] = await listed(call, "?id=" + addressed.id)
  const application = await submit(current!.approval_payload!)
  await approve(application, 1)
  await approve(application, 2)
  const order = {
    ...addressed,
    expected_revision: 1,
    notice,
    status: "ordered",
    change: { type: "ordered", application_number: application.id },
  }
  expect(await answer(path, order)).toMatchObject({ status: 200, revision: 2 })
  const received = {
    ...order,
    expected_revision: 2,
    status: "received",
    receipts: [{ received_on: "2026-06-10", note: null }],
    change: { type: "received" },
  }
  expect(await answer(path, { ...received, recipient_person_id: undefined })).toMatchObject({
    status: 409,
    error: "invalid_purchase_transition",
  })
  expect(await answer(path, received, withoutPeople)).toMatchObject({ status: 200, revision: 3 })
  const corrected = { ...received, expected_revision: 3, change: { type: "corrected" } }
  expect(await answer(path, corrected, withoutPeople)).toMatchObject(forbidden)
  expect(await answer(path, { ...corrected, recipient_person_id: undefined })).toMatchObject({
    status: 200,
    revision: 4,
  })
  // 宛先から外しても、前の版が指している。
  expect(await deleteRecord(call, `external/people/${person.id}`, 1)).toMatchObject({
    status: 409,
    error: "person_referenced",
  })
})

test("分納は明細ごとの未検収数量と期限を持ち、超過受領と検収の重複を拒否する", async () => {
  const { subjectOf, call, fixture } = await setup()
  expect((await call("external/counterparties", await subjectOf(supplier))).status).toBe(200)
  const { submit, approve } = await prepareReview(fixture, call, "purchase_review")
  const req = { ...request, lines: [{ ...request.lines[0]!, quantity: 5, unit_minor: 100000 }] }
  expect((await call(path, req)).status).toBe(200)
  const [pending] = await listed(call, "?id=" + req.id)
  const application = await submit(pending!.approval_payload!)
  await approve(application, 1)
  await approve(application, 2)
  const order = {
    ...req,
    expected_revision: 1,
    notice: {
      ...notice,
      delivery_place: null,
      pending: [{ item: "delivery_place", reason: "To confirm", scheduled_on: "2026-06-04" }],
    },
    status: "ordered",
    change: { type: "ordered", application_number: application.id },
  }
  expect((await call(path, order, undefined, undefined, procedure)).status).toBe(200)
  expect(await listed(call, "?pending_by=2026-06-03")).toEqual([])
  expect(await listed(call, "?pending_by=2026-06-04")).toHaveLength(1)
  const receipt = { received_on: "2026-06-10", note: null, quantities: [2] }
  const received = {
    ...order,
    expected_revision: 2,
    status: "received",
    receipts: [receipt],
    change: { type: "received" },
  }
  expect((await call(path, received)).status).toBe(200)
  expect(await listed(call, "?inspection_by=2026-07-10")).toHaveLength(1)
  const inspection = { inspected_on: "2026-06-11", result: "accepted", note: null }
  const first = {
    ...received,
    expected_revision: 3,
    inspections: [inspection],
    change: { type: "inspected" },
  }
  expect((await call(path, { ...first, status: "accepted" })).status).toBe(400)
  expect((await call(path, first)).status).toBe(200)
  expect(await listed(call, "?inspection_by=2026-07-10")).toEqual([])
  expect(await listed(call, "?id=" + req.id)).toMatchObject([
    { remaining_acceptance_quantities: [3] },
  ])
  const next = (quantity: number) => ({
    ...first,
    expected_revision: 4,
    receipts: [receipt, { ...receipt, received_on: "2026-06-15", quantities: [quantity] }],
    change: { type: "received" },
  })
  expect((await call(path, next(4))).status).toBe(400)
  expect((await call(path, next(3))).status).toBe(200)
  const accepted = {
    ...next(3),
    expected_revision: 5,
    status: "accepted",
    inspections: [inspection, { ...inspection, inspected_on: "2026-06-16" }],
    change: { type: "inspected" },
  }
  expect((await call(path, accepted)).status).toBe(200)
  expect(await listed(call, "?id=" + req.id)).toMatchObject([
    { remaining_acceptance_quantities: [0], status: "accepted" },
  ])
})

test("契約の総額は別々の発注、契約改定、減額後の再増額でも守り、取消だけ枠を戻す", async () => {
  const { subjectOf, call, fixture } = await setup(
    ["counterparty:read", "contract:read", "contract:write"],
    { PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT: "true" },
  )
  expect((await call("external/counterparties", await subjectOf(supplier))).status).toBe(200)
  const agreement = {
    ...contract,
    pricing: { method: "fixed", currency: "JPY", amount_minor: 1_000_000 },
  }
  expect((await call("commerce/contracts", agreement)).status).toBe(200)
  const amount = (total_minor: number) => ({
    total_minor,
    lines: [{ ...request.lines[0]!, unit_minor: total_minor, amount_minor: total_minor }],
  })
  const place = async (total: number, revision = 1) => {
    const draft = {
      ...request,
      id: crypto.randomUUID(),
      ...amount(total),
      contract: { id: agreement.id, revision },
    }
    expect((await call(path, draft)).status).toBe(200)
    return {
      ...draft,
      expected_revision: 1,
      notice,
      status: "ordered",
      change: { type: "ordered", application_number: null },
    }
  }
  const orders = [await place(600_000), await place(600_000)]
  const keys = orders.map(() => crypto.randomUUID())
  const results = await Promise.all(orders.map((order, index) => call(path, order, keys[index])))
  expect(results.map((result) => result.status).sort((a, b) => a - b)).toEqual([200, 409])
  const won = results.findIndex((result) => result.status === 200)
  const first = orders[won]!
  const second = orders[1 - won]!
  expect(await (await call(path, first, keys[won])).json()).toEqual({ id: first.id, revision: 2 })
  expect(await (await call(path, second)).text()).toContain("purchase_approval_required")
  expect(
    (
      await call("commerce/contracts", {
        ...agreement,
        expected_revision: 1,
        terms: "Revised scope",
        change: { type: "amended", agreed_on: "2026-06-01", effective_on: "2026-06-01" },
      })
    ).status,
  ).toBe(200)
  const other = await place(600_000, 2)
  expect((await call(path, other)).status).toBe(409)
  const amend = (total: number, expected_revision: number) =>
    call(path, {
      ...first,
      expected_revision,
      ...amount(total),
      change: { type: "amended", agreed_on: "2026-06-02" },
    })
  expect((await amend(400_000, 2)).status).toBe(200)
  expect((await call(path, other)).status).toBe(200)
  expect(await (await amend(400_001, 3)).text()).toContain("purchase_approval_required")
  expect(
    (
      await call(path, {
        ...other,
        expected_revision: 2,
        status: "cancelled",
        change: { type: "cancelled" },
      })
    ).status,
  ).toBe(200)
  expect((await amend(600_000, 3)).status).toBe(200)

  // 超過分は通常承認で発注でき、その分も次の承認省略の判定に含める。
  const { submit, approve } = await prepareReview(fixture, call, "purchase_review")
  const approval = await submit((await listed(call, "?id=" + second.id))[0]!.approval_payload!)
  await approve(approval, 1)
  await approve(approval, 2)
  expect(
    (
      await call(
        path,
        { ...second, change: { type: "ordered", application_number: approval.id } },
        undefined,
        undefined,
        procedure,
      )
    ).status,
  ).toBe(200)
  expect((await call(path, await place(1, 2))).status).toBe(409)
})

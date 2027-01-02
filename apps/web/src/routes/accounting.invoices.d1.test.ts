import { RecordInvoice } from "@open-base/core/billing/invoice/application/record-invoice"
import { concurrentRetry } from "@tests/accounting/concurrent-retry.test-support"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { expect, test } from "vitest"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { prepareReview } from "@tests/prepare-review"
import { recordExternalOrganization } from "@tests/external-subject"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"

const root = "accounting/invoices"
const procedure = "invoice_review@1"
const everything = [
  "counterparty:read",
  "counterparty:write",
  "organization:read",
  "tax:read",
  "tax:write",
  "contract:read",
  "order:read",
  "invoice:read",
  "invoice:write",
  "invoice:payment",
]

type Json = Record<string, unknown>
type Listed = Json & {
  id: string
  revision: number
  status: string
  total_minor: number
  approval_payload: Json | null
  issue: { number: number; issued_at: string } | null
  tax_result: { groups: Json[]; tax_minor: number; total_minor: number }
}
type Receivable = Json & { invoice_id: string; outstanding_minor: number }

const customer = {
  id: crypto.randomUUID(),
  name: "Example Customer",
  status: "active",
  relationships: [{ role: "customer", starts_on: null, ends_on: null }],
  expected_revision: 0,
  reason: "Register",
}
const counterparty = { id: customer.id, revision: 1, name: customer.name }
const selfProfile = {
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
}

const line = (amount: number, category = "standard", extra: Json = {}) => ({
  description: "Service",
  quantity: 1,
  unit_minor: amount,
  discount_minor: 0,
  amount_minor: amount,
  tax: { category, taxed_on: "2027-04-10", date_basis: "delivery", transitional: null },
  order_line: null as number | null,
  ...extra,
})
const invoice = (lines: Json[] = [line(10000)], extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  kind: "invoice",
  original: null as Json | null,
  basis: null as Json | null,
  counterparty,
  issued_on: "2027-04-10",
  due_on: "2027-05-31" as string | null,
  price_basis: "exclusive",
  lines,
  note: null as string | null,
  status: "draft",
  change: { type: "drafted" } as Json,
  reason: "Bill the customer",
  ...extra,
})
const payment = (amount: number, allocations: Json[], extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  counterparty,
  received_on: "2027-05-10",
  amount_minor: amount,
  method: "bank_transfer",
  reference: null as string | null,
  allocations,
  status: "active",
  change: { type: "recorded" } as Json,
  reason: "Received",
  ...extra,
})

async function setup(
  options: {
    features?: string
    permissions?: string[]
    accounts?: string
    profile?: Json | null
  } = {},
) {
  const api = await employedApiFixture(
    "/",
    options.features ??
      "counterparty,organization,tax,contract,opportunity,quotation,order,invoice",
    options.permissions ?? everything,
    0,
    options.accounts === undefined ? {} : { INVOICE_JOURNAL_ACCOUNTS: options.accounts },
  )
  expect((await api.call("external/counterparties", await api.subjectOf(customer))).status).toBe(
    200,
  )
  if (options.profile !== null) {
    expect(
      (await api.call("accounting/taxes/profiles", options.profile ?? selfProfile)).status,
    ).toBe(200)
  }
  const review = await prepareReview(api.fixture, api.call, "invoice_review")
  type Options = { key?: string; procedure?: string }
  const send = (resource: string, body: unknown, options: Options = {}) =>
    api.call(
      resource === "invoices" ? root : `${root}/${resource}`,
      body,
      options.key,
      undefined,
      "procedure" in options ? options.procedure : procedure,
    )
  const read = async <T = Json>(resource: string, query = "") => {
    const response = await api.call(
      `${resource === "invoices" ? root : `${root}/${resource}`}${query}`,
    )
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  const listed = async (id: string) =>
    (await read<{ data: Listed[] }>("invoices", `?id=${id}`)).data[0]!
  /** 最新の版を申請し、本人以外の二人が承認する。 */
  const approved = async (id: string) => {
    const current = await listed(id)
    const application = await review.submit(current.approval_payload!)
    await review.approve(application, 1)
    await review.approve(application, 2)
    return application.id
  }
  /** 承認を受けて、下書きの版を交付する。 */
  const issuing = async (draft: Json & { id: string }) => {
    const current = await listed(draft.id)
    return {
      ...draft,
      expected_revision: current.revision,
      status: "issued",
      change: { type: "issued", application_number: await approved(draft.id) },
      reason: "Approved",
    }
  }
  /** 下書きを保存し、承認を受けて交付する。 */
  const issue = async (draft: Json & { id: string }) => {
    const drafted = await send("invoices", draft)
    expect(drafted.status, await drafted.clone().text()).toBe(200)
    const issued = await send("invoices", await issuing(draft))
    expect(issued.status).toBe(200)
    return listed(draft.id)
  }
  const receivables = (query = "") =>
    read<{ data: Receivable[] }>("receivables", query).then((body) => body.data)
  const insert = (table: string, id: string, revision: number, snapshot: Json) =>
    api.db
      .prepare(
        `INSERT INTO ${table} (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        api.person.accountId,
        "request",
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  return { ...api, send, read, listed, approved, issuing, issue, receivables, insert, review }
}

test("請求は機能と権限を確かめ、取引先、消費税、受注、契約の参照には各所有者の権限を求める", async () => {
  const reader = await employedApiFixture(
    "/",
    "counterparty,organization,tax,invoice",
    ["invoice:read"],
    0,
  )
  expect((await reader.call(root, invoice())).status).toBe(403)
  expect((await reader.call(`${root}/payments`, payment(1, []))).status).toBe(403)
  expect(
    (await reader.call(root, undefined, undefined, "counterparty,organization,tax")).status,
  ).toBe(404)
  expect((await reader.call(root)).status).toBe(200)
  const withoutTax = await setup({
    permissions: everything.filter((key) => key !== "tax:read"),
    profile: null,
  })
  const tax = await withoutTax.send("invoices", invoice())
  expect(tax.status).toBe(403)
  expect(await tax.text()).toContain("tax_reference_forbidden")
  const withoutParty = await setup({
    permissions: everything.filter((key) => key !== "counterparty:read"),
  })
  const party = await withoutParty.send("invoices", invoice())
  expect(party.status).toBe(403)
  expect(await party.text()).toContain("counterparty_reference_forbidden")
  const withoutOrder = await setup({
    permissions: everything.filter((key) => key !== "order:read"),
  })
  const order = await withoutOrder.send(
    "invoices",
    invoice([line(1000, "standard", { order_line: 1 })], {
      basis: { type: "order", order_id: crypto.randomUUID() },
    }),
  )
  expect(order.status).toBe(403)
  expect(await order.text()).toContain("order_reference_forbidden")
})

test("登録のない課税事業者、期限切れ、端数処理未設定の請求書は作らない", async () => {
  const unregistered = await setup({ profile: { ...selfProfile, registrations: [] } })
  const missing = await unregistered.send("invoices", invoice())
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("invoice_issuer_unregistered")
  const expired = await setup({
    profile: {
      ...selfProfile,
      registrations: [
        { number: "T1234567890123", effective_on: "2023-10-01", expires_on: "2027-03-31" },
      ],
    },
  })
  const lapsed = await expired.send("invoices", invoice())
  expect(lapsed.status).toBe(409)
  expect(await lapsed.text()).toContain("invoice_issuer_unregistered")
  const unset = await setup({ profile: { ...selfProfile, invoice_rounding: null } })
  const rounding = await unset.send("invoices", invoice())
  expect(rounding.status).toBe(409)
  expect(await rounding.text()).toContain("invoice_tax_rounding_unset")
})

test("登録前の取引をまとめて適格扱いせず、登録日からの明細だけを交付する", async () => {
  const api = await setup({
    profile: {
      ...selfProfile,
      registrations: [{ number: "T1234567890123", effective_on: "2027-01-01", expires_on: null }],
    },
  })
  const dated = (taxed_on: string) => ({ ...line(10000), tax: { ...line(10000).tax, taxed_on } })
  const valid = dated("2027-01-01")
  const draft = invoice([valid], { issued_on: "2027-01-02" })
  const mixed = await api.send("invoices", { ...draft, lines: [dated("2026-12-31"), valid] })
  expect(mixed.status).toBe(409)
  expect(await mixed.text()).toContain("invoice_issuer_registration_period_mismatch")
  expect((await api.send("invoices", draft)).status).toBe(200)
  expect((await api.send("invoices", await api.issuing(draft))).status).toBe(200)
  expect(await api.listed(draft.id)).toMatchObject({
    status: "issued",
    issuer: { registration_number: "T1234567890123" },
    tax_result: { groups: [{ consideration_minor: 10000, tax_minor: 1000, lines: [0] }] },
  })
})

test("再登録で空白期間の取引が適格にならない", async () => {
  const api = await setup({
    profile: {
      ...selfProfile,
      registrations: [
        { number: "T1234567890123", effective_on: "2023-10-01", expires_on: "2027-03-31" },
        { number: "T1234567890123", effective_on: "2027-04-02", expires_on: null },
      ],
    },
  })
  const gap = await api.send(
    "invoices",
    invoice([{ ...line(10000), tax: { ...line(10000).tax, taxed_on: "2027-04-01" } }]),
  )
  expect(gap.status).toBe(409)
  expect(await gap.text()).toContain("invoice_issuer_registration_period_mismatch")
})

test("登録の履歴のない免税事業者は番号なしで申請して承認を受け、交付と消し込みができる", async () => {
  const profile = { ...selfProfile, taxable: "exempt", registrations: [] }
  const api = await setup({ profile })
  const draft = invoice()
  expect((await api.send("invoices", draft)).status).toBe(200)
  const listed = await api.listed(draft.id)
  expect(listed).toMatchObject({ issuer: { registration_number: null }, total_minor: 11000 })
  expect(JSON.parse(String(listed.approval_payload!.invoice_terms))).toMatchObject({
    qualified: false,
  })
  expect((await api.send("invoices", await api.issuing(draft))).status).toBe(200)
  expect(await api.listed(draft.id)).toMatchObject({
    status: "issued",
    issuer: { registration_number: null },
  })
  expect(
    (await api.send("payments", payment(11000, [{ invoice_id: draft.id, amount_minor: 11000 }])))
      .status,
  ).toBe(200)
  expect(await api.receivables()).toEqual([])
  expect(await api.receivables("?as_of=2027-04-09")).toEqual([])
  expect(await api.receivables("?as_of=2027-04-10")).toMatchObject([{ outstanding_minor: 11000 }])
  expect(await api.receivables("?as_of=2027-05-10")).toEqual([])
  expect(await api.receivables("?recorded_through=2000-01-01T00:00:00.000Z")).toEqual([])
  const unset = await setup({ profile: { ...profile, invoice_rounding: null } })
  expect(await (await unset.send("invoices", invoice())).text()).toContain(
    "invoice_tax_rounding_unset",
  )
  const missing = await setup({ profile: null })
  expect(await (await missing.send("invoices", invoice())).text()).toContain(
    "invoice_issuer_unregistered",
  )
})

test("税率の混在する請求書は税率ごとに一回だけ端数処理し、取引の日付で税率を選び、税額を固定する", async () => {
  const { send, listed, issuing, read, call } = await setup()
  const draft = invoice([
    line(1005),
    line(1005),
    line(1050, "reduced_food"),
    line(1050, "reduced_food"),
    line(1001, "reduced_food", {
      tax: {
        category: "reduced_food",
        taxed_on: "2027-03-31",
        date_basis: "delivery",
        transitional: null,
      },
    }),
  ])
  expect(await (await send("invoices", draft)).json()).toEqual({ id: draft.id, revision: 1 })
  const saved = await listed(draft.id)
  // 明細ごとに切り捨てれば10%は200円、1%は20円になる。請求書の税率ごとに一回だけ切り捨てる。
  expect(saved.tax_result.groups).toMatchObject([
    { rate_percent: 10, consideration_minor: 2010, tax_minor: 201, lines: [0, 1] },
    { rate_percent: 8, reduced: true, consideration_minor: 1001, tax_minor: 80, lines: [4] },
    { rate_percent: 1, reduced: true, consideration_minor: 2100, tax_minor: 21, lines: [2, 3] },
  ])
  expect(saved).toMatchObject({
    total_minor: 5413,
    issuer: { name: "Example Company", registration_number: "T1234567890123" },
    issue: null,
  })
  const inclusive = invoice([line(1100), line(1010, "reduced_food")], { price_basis: "inclusive" })
  expect((await send("invoices", inclusive)).status).toBe(200)
  expect((await listed(inclusive.id)).tax_result).toMatchObject({
    tax_minor: 110,
    total_minor: 2110,
  })
  const issuingVersion = await issuing(draft)
  const copy = { sha256: "a".repeat(64), byte_size: 3471 }
  const issuedVersion = { ...issuingVersion, change: { ...issuingVersion.change, copy } }
  expect(
    (
      await send("invoices", {
        ...issuingVersion,
        change: { ...issuedVersion.change, copy: { ...copy, sha256: "invalid" } },
      })
    ).status,
  ).toBe(400)
  expect((await send("invoices", issuedVersion)).status).toBe(200)
  const issued = await listed(draft.id)
  expect(issued).toMatchObject({ change: { copy } })
  const period = "?tax_groups=1&from=2027-04-01&to=2027-04-30"
  expect(await read("invoices", period)).toMatchObject({
    tax_groups: expect.arrayContaining([
      expect.objectContaining({ side: "sales", rate_percent: 10, tax_minor: 201 }),
      expect.objectContaining({ rate_percent: 8, tax_minor: 80 }),
      expect.objectContaining({ rate_percent: 1, tax_minor: 21 }),
    ]),
  })
  expect(
    await read("invoices", period + "&recorded_through=2000-01-01T00:00:00.000Z"),
  ).toMatchObject({ tax_groups: [] })
  expect((await call(root + period + "&status=draft")).status).toBe(400)
  expect(issued).toMatchObject({ status: "issued", total_minor: 5413, issue: { number: 1 } })
  expect(issued.tax_result).toEqual(saved.tax_result)
  const mismatch = await send("invoices", invoice([{ ...line(1000), amount_minor: 999 }]))
  expect(mismatch.status).toBe(400)
})

test("交付は本人以外の承認を受けた下書きの版だけで、同時の交付は一つだけ通り、番号を振り、内容を変えない", async () => {
  const { send, listed, approved, db, insert } = await setup()
  const draft = invoice()
  expect((await send("invoices", draft)).status).toBe(200)
  const number = await approved(draft.id)
  const issuing = (application: number) => ({
    ...draft,
    expected_revision: 1,
    status: "issued",
    change: { type: "issued", application_number: application },
    reason: "Approved",
  })
  const unavailable = await send("invoices", issuing(number), { procedure: undefined })
  expect(unavailable.status).toBe(503)
  expect(await unavailable.text()).toContain("invoice_approval_unavailable")
  expect((await send("invoices", issuing(number), { procedure: "invoice_review@2" })).status).toBe(
    409,
  )
  expect((await send("invoices", issuing(number + 1000))).status).toBe(409)
  const changed = await send("invoices", { ...issuing(number), note: "Changed after approval" })
  expect(changed.status).toBe(409)
  const results = await Promise.all([
    send("invoices", issuing(number)),
    send("invoices", issuing(number)),
  ])
  expect(results.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await listed(draft.id)).toMatchObject({
    status: "issued",
    issue: { number: 1 },
    approval: { application_number: number, invoice_revision: 1 },
  })
  const revise = { ...draft, expected_revision: 2, change: { type: "revised" } }
  const final = await send("invoices", revise)
  expect(final.status).toBe(409)
  expect(await final.text()).toContain("invoice_final")
  const stored = await db
    .prepare("SELECT snapshot_json FROM invoice_revisions WHERE record_id = ? AND revision = 2")
    .bind(draft.id)
    .first<{ snapshot_json: string }>()
  const snapshot = JSON.parse(stored!.snapshot_json) as Json
  await expect(
    insert("invoice_revisions", draft.id, 3, {
      ...snapshot,
      expected_revision: 2,
      note: "Rewritten",
      status: "voided",
      change: { type: "voided", application_number: 1 },
    }),
  ).rejects.toThrow(/invoice_content_changed/)
  await expect(
    db
      .prepare("UPDATE invoice_revisions SET recorded_at = 'x' WHERE record_id = ?")
      .bind(draft.id)
      .run(),
  ).rejects.toThrow()
  await expect(
    db.prepare("DELETE FROM invoice_issues WHERE invoice_id = ?").bind(draft.id).run(),
  ).rejects.toThrow()
  const key = crypto.randomUUID()
  const second = invoice()
  for (let i = 0; i < 2; i++) {
    expect(await (await send("invoices", second, { key })).json()).toEqual({
      id: second.id,
      revision: 1,
    })
  }
  expect((await send("invoices", { ...second, note: "Other" }, { key })).status).toBe(409)
})

test("会社が付けた番号は訂正で後から付けられて変えられず、返還の請求書も含めてほかの請求書と重ねられない", async () => {
  const { send, read, listed, issuing } = await setup()
  const refused = async (body: unknown, code: string) => {
    const response = await send("invoices", body)
    expect(response.status).toBe(409)
    expect(await response.text()).toContain(code)
  }
  const draft = invoice()
  expect((await send("invoices", draft)).status).toBe(200)
  const numbered = {
    ...draft,
    number: "INV-001",
    expected_revision: 1,
    change: { type: "revised" },
  }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await send("invoices", numbered, { key })).json()).toEqual({
      id: draft.id,
      revision: 2,
    })
  }
  for (const number of ["INV-002", undefined]) {
    await refused({ ...numbered, expected_revision: 2, number }, "invalid_invoice_transition")
  }
  expect((await send("invoices", await issuing(numbered))).status).toBe(200)
  // 交付の順に振る連番は、会社が付けた番号とは別に持つ。
  expect(await listed(draft.id)).toMatchObject({ number: "INV-001", issue: { number: 1 } })
  const returned = invoice(
    [
      line(1000, "standard", {
        tax: {
          category: "standard",
          taxed_on: "2027-04-10",
          date_basis: "original_sale",
          transitional: null,
        },
      }),
    ],
    {
      kind: "return",
      original: { invoice_id: draft.id },
      due_on: null,
      issued_on: "2027-04-20",
      number: "INV-001",
    },
  )
  await refused(returned, "invoice_number_taken")
  expect((await send("invoices", { ...returned, number: "RET-001" })).status).toBe(200)

  const answers = await Promise.all(
    [0, 1].map(() => send("invoices", invoice(undefined, { number: "INV-002" }))),
  )
  expect(answers.map((answer) => answer.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await answers.find((answer) => answer.status === 409)!.text()).toContain(
    "invoice_number_taken",
  )
  expect(await read("invoices", "?number=INV-001")).toMatchObject({
    data: [{ id: draft.id, revision: 3 }],
    next_offset: null,
  })
  expect(await read("invoices", "?number=INV-00")).toMatchObject({ data: [] })
})

test("交付した請求書の誤りは承認を受けた取消と、取り消した請求書を指す修正した請求書の交付で直す", async () => {
  const { send, listed, approved, issue, issuing, receivables, call } = await setup()
  const wrong = await issue(invoice([line(10000)]))
  // 交付済みの版は、登録情報が更新されても入金や取消に使える。
  expect(
    (
      await call("accounting/taxes/profiles", {
        ...selfProfile,
        expected_revision: 1,
        name: "Renamed Company",
        change: { type: "updated" },
        reason: "Renamed",
      })
    ).status,
  ).toBe(200)
  const paid = payment(5000, [{ invoice_id: wrong.id, amount_minor: 5000 }])
  expect((await send("payments", paid)).status).toBe(200)
  const voiding = (application: number) => ({
    ...invoice(),
    id: wrong.id,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: application },
    reason: "Wrong amount",
  })
  const blocked = await send("invoices", voiding(await approved(wrong.id)))
  expect(blocked.status).toBe(409)
  expect(await blocked.text()).toContain("invoice_void_unsettled")
  const released = {
    ...paid,
    expected_revision: 1,
    allocations: [],
    change: { type: "reallocated" },
    reason: "Release before correction",
  }
  expect((await send("payments", released)).status).toBe(200)
  const early = invoice([line(9000)], { original: { invoice_id: wrong.id } })
  const notVoided = await send("invoices", early)
  expect(notVoided.status).toBe(409)
  expect(await notVoided.text()).toContain("invoice_original_invalid")
  expect(
    (await send("invoices", { ...voiding(await approved(wrong.id)), lines: [line(10000)] })).status,
  ).toBe(200)
  expect(await listed(wrong.id)).toMatchObject({
    status: "voided",
    approval: { invoice_revision: 2 },
    approval_payload: null,
  })
  const corrected = await issue(early)
  expect(corrected).toMatchObject({ status: "issued", total_minor: 9900, issue: { number: 2 } })
  const another = invoice([line(1000)], { original: { invoice_id: wrong.id } })
  expect((await send("invoices", another)).status).toBe(200)
  const twice = await send("invoices", await issuing(another))
  expect(twice.status).toBe(409)
  expect(await twice.text()).toContain("invoice_replacement_invalid")
  expect((await receivables()).map((row) => row.invoice_id)).toEqual([corrected.id])
})

test("返還の請求書は交付した元の請求書を指し、税率ごとに元の額を超えず、売掛金から引く", async () => {
  const { send, issue, receivables, insert, db, read } = await setup()
  const original = await issue(invoice([line(10000), line(5000, "reduced_food")]))
  expect(original.total_minor).toBe(16050)
  const returning = (lines: Json[], extra: Json = {}) =>
    invoice(
      lines.map((item) => ({
        ...item,
        tax: { ...(item.tax as Json), date_basis: "original_sale" },
      })),
      {
        kind: "return",
        original: { invoice_id: original.id },
        due_on: null,
        issued_on: "2027-04-20",
        ...extra,
      },
    )
  const first = await issue(returning([line(3000)]))
  const report = await read("invoices", "?tax_groups=1&from=2027-04-01&to=2027-04-30")
  expect(report.tax_groups).toContainEqual(
    expect.objectContaining({
      rate_percent: 10,
      consideration_minor: 7000,
      tax_minor: 700,
      total_minor: 7700,
    }),
  )
  expect(
    (await read("invoices", "?tax_groups=1&from=2027-04-20&to=2027-04-20")).tax_groups,
  ).toMatchObject([{ rate_percent: 10, tax_minor: -300, total_minor: -3300 }])
  expect(first).toMatchObject({ kind: "return", total_minor: 3300, issue: { number: 2 } })
  expect(await receivables("?as_of=2027-04-19")).toMatchObject([{ outstanding_minor: 16050 }])
  expect(await receivables("?as_of=2027-04-20")).toMatchObject([{ outstanding_minor: 12750 }])
  const exceeding = await send("invoices", returning([line(7001)]))
  expect(exceeding.status).toBe(409)
  expect(await exceeding.text()).toContain("invoice_return_exceeds")
  const otherRate = await send("invoices", returning([line(5001, "reduced_food")]))
  expect(otherRate.status).toBe(409)
  expect(await otherRate.text()).toContain("invoice_return_exceeds")
  expect((await send("invoices", returning([line(1000)], { due_on: "2027-05-31" }))).status).toBe(
    400,
  )
  const unissued = invoice([line(1000)])
  expect((await send("invoices", unissued)).status).toBe(200)
  const draftOriginal = await send(
    "invoices",
    returning([line(100)], { original: { invoice_id: unissued.id } }),
  )
  expect(draftOriginal.status).toBe(409)
  expect(await draftOriginal.text()).toContain("invoice_original_invalid")
  expect(await receivables()).toMatchObject([
    { invoice_id: original.id, total_minor: 16050, returned_minor: 3300, outstanding_minor: 12750 },
  ])
  const pay = payment(12751, [{ invoice_id: original.id, amount_minor: 12751 }])
  const over = await send("payments", pay)
  expect(over.status).toBe(409)
  expect(await over.text()).toContain("invoice_overallocated")
  const stored = await db
    .prepare("SELECT snapshot_json FROM invoice_revisions WHERE record_id = ? AND revision = 2")
    .bind(first.id)
    .first<{ snapshot_json: string }>()
  const snapshot = JSON.parse(stored!.snapshot_json) as Json & { tax_result: Json }
  const id = crypto.randomUUID()
  const raw = {
    ...snapshot,
    id,
    expected_revision: 0,
    total_minor: 12751,
    tax_result: { ...snapshot.tax_result, total_minor: 12751 },
  }
  await expect(insert("invoice_revisions", id, 1, raw)).rejects.toThrow(/invoice_/)
})

test("入金は一部の入金、払い過ぎ、複数の請求書への消し込みを記録し、残りを超えて消し込まない", async () => {
  const { send, read, issue, receivables } = await setup()
  const first = await issue(invoice([line(10000)]))
  const second = await issue(invoice([line(5000)], { due_on: "2027-06-30" }))
  const partial = payment(5000, [{ invoice_id: first.id, amount_minor: 5000 }])
  expect(await (await send("payments", partial)).json()).toEqual({ id: partial.id, revision: 1 })
  expect(await receivables()).toMatchObject([
    { invoice_id: first.id, allocated_minor: 5000, outstanding_minor: 6000 },
    { invoice_id: second.id, outstanding_minor: 5500 },
  ])
  const overdue = await receivables("?overdue_on=2027-06-01")
  expect(overdue.map((row) => row.invoice_id)).toEqual([first.id])
  const both = payment(12000, [
    { invoice_id: first.id, amount_minor: 6000 },
    { invoice_id: second.id, amount_minor: 5500 },
  ])
  expect((await send("payments", both)).status).toBe(200)
  const listed = await read<{ data: Json[] }>("payments", `?id=${both.id}`)
  expect(listed.data).toMatchObject([{ allocated_minor: 11500, unapplied_minor: 500 }])
  expect(await receivables()).toEqual([])
  const byInvoice = await read<{ data: Json[] }>("payments", `?invoice_id=${first.id}`)
  expect(byInvoice.data.map((row) => row.id)).toEqual(expect.arrayContaining([partial.id, both.id]))
  expect(byInvoice.data).toHaveLength(2)
  const extra = await send("payments", payment(1, [{ invoice_id: first.id, amount_minor: 1 }]))
  expect(extra.status).toBe(409)
  expect(await extra.text()).toContain("invoice_overallocated")
  const draft = invoice()
  expect((await send("invoices", draft)).status).toBe(200)
  const toDraft = await send("payments", payment(1, [{ invoice_id: draft.id, amount_minor: 1 }]))
  expect(toDraft.status).toBe(409)
  expect(await toDraft.text()).toContain("invoice_allocation_invalid")
  const unknown = { id: crypto.randomUUID(), revision: 1, name: "Unknown" }
  const outdated = await send("payments", payment(1, [], { counterparty: unknown }))
  expect(outdated.status).toBe(409)
  expect(await outdated.text()).toContain("invoice_payment_counterparty_outdated")
  const voided = {
    ...partial,
    expected_revision: 1,
    allocations: [],
    status: "voided",
    change: { type: "voided" },
    reason: "Recorded twice",
  }
  expect((await send("payments", voided)).status).toBe(200)
  expect(await receivables()).toMatchObject([{ invoice_id: first.id, outstanding_minor: 5000 }])
  expect((await send("payments", { ...voided, expected_revision: 2 })).status).toBe(409)
  const changed = {
    ...both,
    expected_revision: 1,
    amount_minor: 13000,
    change: { type: "reallocated" },
  }
  expect((await send("payments", changed)).status).toBe(409)
})

test("過払分だけを返金記録でき、変更や再利用は取消の後に限る", async () => {
  const { send, read, issue } = await setup()
  const draft = invoice([line(1000)])
  await issue(draft)
  const paid = payment(1200, [{ invoice_id: draft.id, amount_minor: 1100 }])
  expect((await send("payments", paid)).status).toBe(200)
  const refund = {
    id: crypto.randomUUID(),
    refunded_on: "2027-05-11",
    amount_minor: 100,
    method: "bank_transfer",
    reference: "refund",
    status: "active",
  }
  const payback = { ...paid, expected_revision: 1, change: { type: "refunded" }, refunds: [refund] }
  expect(
    (await send("payments", { ...payback, refunds: [{ ...refund, amount_minor: 101 }] })).status,
  ).toBe(400)
  expect(
    (await send("payments", { ...payback, refunds: [{ ...refund, refunded_on: "2027-05-09" }] }))
      .status,
  ).toBe(400)
  expect((await send("payments", { ...payback, allocations: [] })).status).toBe(409)
  const key = crypto.randomUUID()
  expect((await send("payments", payback, { key })).status).toBe(200)
  expect((await send("payments", payback, { key })).status).toBe(200)
  expect(await read("payments")).toMatchObject({
    data: [{ unapplied_minor: 0, allocated_minor: 1100, refunds: [refund] }],
  })
  expect(
    (
      await send("payments", {
        ...payback,
        expected_revision: 2,
        refunds: [],
        change: { type: "reallocated" },
      })
    ).status,
  ).toBe(409)
  const cancel = {
    ...payback,
    expected_revision: 2,
    change: { type: "refund_voided", refund_id: refund.id },
    refunds: [{ ...refund, status: "voided" }],
  }
  expect(
    (
      await send("payments", {
        ...cancel,
        refunds: [{ ...refund, amount_minor: 1, status: "voided" }],
      })
    ).status,
  ).toBe(409)
  expect((await send("payments", cancel)).status).toBe(200)
  expect(await read("payments")).toMatchObject({
    data: [{ unapplied_minor: 100, allocated_minor: 1100, refunds: cancel.refunds }],
  })
})

test("入金の承認を設定すると、本人が申請して別人が承認した本文と次の版だけを保存する", async () => {
  const { send, read, review, fixture } = await setup()
  Object.assign(fixture.context.env, { INVOICE_PAYMENT_APPROVAL_PROCEDURE: procedure })
  const paid = payment(100, [])
  expect((await send("payments", paid)).status).toBe(409)
  const preview = await send("payments", { preview: paid })
  expect(preview.status).toBe(200)
  expect(await read("payments")).toMatchObject({ data: [] })
  const payload = (await preview.json()) as { approval_payload: Json }
  expect(payload.approval_payload).toMatchObject({
    invoice_action: "payment_recorded",
    invoice_record_id: paid.id,
    invoice_record_revision: 1,
  })
  const application = await review.submit(payload.approval_payload)
  const saved = { ...paid, approval: { type: "approved", application_number: application.id } }
  expect((await send("payments", saved)).status).toBe(409)
  await review.approve(application, 1)
  await review.approve(application, 2)
  expect((await send("payments", { ...saved, amount_minor: 101 })).status).toBe(409)
  const key = crypto.randomUUID()
  expect((await send("payments", saved, { key })).status).toBe(200)
  expect((await send("payments", saved, { key })).status).toBe(200)
  const next = { ...saved, expected_revision: 1, change: { type: "reallocated" } }
  expect((await send("payments", next)).status).toBe(409)
  expect((await send("payments", { ...next, approval: undefined })).status).toBe(409)
  expect(await read("payments")).toMatchObject({
    data: [{ approval: saved.approval, unapplied_minor: 100 }],
  })
})

test("一件の入金を、100枚を超える請求書へ一度に消し込む", async () => {
  const { send, issue, insert, db, receivables, read } = await setup()
  const first = await issue(invoice([line(100)]))
  const versions = await db
    .prepare("SELECT snapshot_json FROM invoice_revisions WHERE record_id = ? ORDER BY revision")
    .bind(first.id)
    .all<{ snapshot_json: string }>()
  const ids = Array.from({ length: 150 }, () => crypto.randomUUID())
  for (const id of ids) {
    for (const [index, version] of versions.results.entries()) {
      await insert("invoice_revisions", id, index + 1, { ...JSON.parse(version.snapshot_json), id })
    }
  }
  expect(await receivables("?limit=1")).toMatchObject([{ outstanding_minor: 110 }])
  const paid = payment(
    151 * 110,
    [first.id, ...ids].map((invoice_id) => ({ invoice_id, amount_minor: 110 })),
  )
  const saved = await send("payments", paid)
  expect(saved.status, await saved.clone().text()).toBe(200)
  expect(await receivables()).toEqual([])
  expect(await read("payments", `?id=${paid.id}`)).toMatchObject({
    data: [{ allocations: paid.allocations }],
  })
})

test("同じ請求書への同時の消し込みは、残りを超える方をデータベースが拒否する", async () => {
  const { send, issue, receivables, insert } = await setup()
  const target = await issue(invoice([line(1000)]))
  const results = await Promise.all(
    [0, 1, 2].map(() =>
      send("payments", payment(1100, [{ invoice_id: target.id, amount_minor: 1100 }])),
    ),
  )
  expect(results.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409, 409])
  for (const response of results.filter((item) => item.status === 409)) {
    expect(await response.text()).toContain("invoice_overallocated")
  }
  expect(await receivables()).toEqual([])
  const raw = payment(1, [{ invoice_id: target.id, amount_minor: 1 }])
  await expect(
    insert("invoice_payment_revisions", raw.id, 1, {
      ...raw,
      allocated_minor: 1,
      unapplied_minor: 0,
    }),
  ).rejects.toThrow(/invoice_overallocated/)
  await expect(
    insert("invoice_payment_revisions", raw.id, 1, {
      ...raw,
      allocations: [{ invoice_id: crypto.randomUUID(), amount_minor: 1 }],
      allocated_minor: 1,
      unapplied_minor: 0,
    }),
  ).rejects.toThrow(/invoice_allocation_invalid/)
})

test("請求書は交付の日に有効な顧客の最新の版と、発行者の最新の登録情報で交付し、再送は後の変更によらず同じ版を返す", async () => {
  const { send, issuing, call, subjectOf } = await setup()
  const draft = invoice()
  const key = crypto.randomUUID()
  expect((await send("invoices", draft, { key })).status).toBe(200)
  const updated = {
    ...selfProfile,
    expected_revision: 1,
    name: "Renamed Company",
    change: { type: "updated" },
    reason: "Renamed",
  }
  expect((await call("accounting/taxes/profiles", updated)).status).toBe(200)
  const issuer = await send("invoices", await issuing(draft))
  expect(issuer.status).toBe(409)
  expect(await issuer.text()).toContain("invoice_issuer_outdated")
  const renamed = {
    ...(await subjectOf(customer)),
    expected_revision: 1,
    name: "Renamed Customer",
    relationships: [{ role: "customer", starts_on: null, ends_on: "2027-04-30" }],
  }
  const changed = await call("external/counterparties", renamed)
  expect(changed.status, await changed.clone().text()).toBe(200)
  const outdated = await send("invoices", invoice())
  expect(outdated.status).toBe(409)
  expect(await outdated.text()).toContain("invoice_customer_outdated")
  const current = { ...counterparty, revision: 2, name: renamed.name }
  const inactive = await send(
    "invoices",
    invoice([line(10000)], { counterparty: current, issued_on: "2027-05-01" }),
  )
  expect(inactive.status).toBe(409)
  expect(await inactive.text()).toContain("invoice_customer_inactive")
  expect((await send("invoices", invoice([line(10000)], { counterparty: current }))).status).toBe(
    200,
  )
  const replay = await send("invoices", draft, { key })
  expect(await replay.json()).toEqual({ id: draft.id, revision: 1 })
})

test("受注から作る請求書は確定した受注の明細を写し、同じ明細を二度交付しない", async () => {
  const { send, issue, issuing, insert, fixture, db, approved } = await setup()
  const orderId = crypto.randomUUID()
  const offering = crypto.randomUUID()
  const agreement = {
    name: "Offer",
    opportunity_id: crypto.randomUUID(),
    customer_id: customer.id,
    customer_revision: 1,
    customer_name: customer.name,
    currency: "JPY",
    valid_through: "2099-01-01",
    lines: [
      {
        offering_id: offering,
        offering_revision: 1,
        offering_name: "Plan",
        quantity: 2,
        unit_minor: 5000,
        discount_minor: 1000,
      },
      {
        offering_id: offering,
        offering_revision: 1,
        offering_name: "Setup",
        quantity: 1,
        unit_minor: 3000,
        discount_minor: 0,
      },
    ],
    total_minor: 12000,
    terms: "Monthly",
  }
  const order = {
    id: orderId,
    expected_revision: 0,
    quotation_id: crypto.randomUUID(),
    quotation_revision: 2,
    application_number: 1,
    confirmation_reference: "CONF-1",
    status: "confirmed",
    reason: "Confirmed",
    agreement,
  }
  await insert("order_catalog_revisions", orderId, 1, order)
  const ordered = (lines: Json[]) => invoice(lines, { basis: { type: "order", order_id: orderId } })
  const plan = line(9000, "standard", {
    description: "Plan",
    quantity: 2,
    unit_minor: 5000,
    discount_minor: 1000,
    order_line: 1,
  })
  for (const action of ["drafted", "revised", "issued"]) {
    const id = crypto.randomUUID()
    const source = { ...order, id, quotation_id: crypto.randomUUID(), application_number: null }
    await insert("order_catalog_revisions", id, 1, source)
    const draft = invoice([plan], { basis: { type: "order", order_id: id } })
    const key = crypto.randomUUID()
    if (action !== "drafted") {
      expect((await send("invoices", draft, { key })).status).toBe(200)
    }
    const command =
      action === "issued"
        ? await issuing(draft)
        : action === "revised"
          ? { ...draft, expected_revision: 1, change: { type: action }, note: "Updated" }
          : draft
    fixture.context.env.DB = interruptLocalD1(db, /insert into "invoice_revisions"/i, () =>
      insert("order_catalog_revisions", id, 2, {
        ...source,
        expected_revision: 1,
        status: "cancelled",
      }),
    )
    const refused = await send("invoices", command)
    fixture.context.env.DB = db
    expect(refused.status, action).toBe(409)
    expect(await refused.text()).toContain("invoice_order_mismatch")
    const count = await db
      .prepare("SELECT count(*) AS n FROM invoice_revisions WHERE record_id=?")
      .bind(draft.id)
      .first("n")
    expect(count).toBe(action === "drafted" ? 0 : 1)
    if (action !== "drafted") {
      expect((await send("invoices", draft, { key })).status).toBe(200)
      expect(
        (
          await send("invoices", {
            ...draft,
            expected_revision: 1,
            status: "discarded",
            change: { type: "discarded" },
          })
        ).status,
      ).toBe(200)
    }
  }
  const mismatch = await send("invoices", ordered([{ ...plan, description: "Other" }]))
  expect(mismatch.status).toBe(409)
  expect(await mismatch.text()).toContain("invoice_order_mismatch")
  const original = ordered([plan, line(500, "standard", { description: "Shipping" })])
  const first = await issue(original)
  expect(first).toMatchObject({ status: "issued", total_minor: 10450 })
  const again = ordered([plan])
  expect((await send("invoices", again)).status).toBe(200)
  const twice = await send("invoices", await issuing(again))
  expect(twice.status).toBe(409)
  expect(await twice.text()).toContain("invoice_order_line_billed")
  await insert("order_catalog_revisions", orderId, 2, {
    ...order,
    expected_revision: 1,
    status: "cancelled",
  })
  const cancelled = await send(
    "invoices",
    ordered([line(3000, "standard", { description: "Setup", order_line: 2 })]),
  )
  expect(cancelled.status).toBe(409)
  expect(await cancelled.text()).toContain("invoice_order_mismatch")
  const voided = await send("invoices", {
    ...original,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: await approved(original.id) },
    reason: "Cancelled order",
  })
  expect(voided.status).toBe(200)
})

test("契約から作る請求書は請求する期間に有効な契約を指し、重なる期間を二度交付しない", async () => {
  const { send, issue, issuing, insert } = await setup()
  const contractId = crypto.randomUUID()
  const contract = (revision: number, extra: Json = {}) => ({
    id: contractId,
    expected_revision: revision - 1,
    counterparty_id: customer.id,
    owner_employee_id: null,
    status: "active",
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type: revision === 1 ? "concluded" : "amended" },
    ...extra,
  })
  await insert("contract_catalog_revisions", contractId, 1, contract(1))
  const billed = (starts_on: string, ends_on: string) =>
    invoice([line(50000)], {
      basis: {
        type: "contract",
        contract_id: contractId,
        contract_revision: 1,
        period: { starts_on, ends_on },
      },
    })
  const april = await issue(billed("2027-04-01", "2027-04-30"))
  expect(april.status).toBe("issued")
  const outside = await send("invoices", billed("2028-03-01", "2028-04-30"))
  expect(outside.status).toBe(409)
  expect(await outside.text()).toContain("invoice_contract_inactive")
  const early = await send("invoices", billed("2027-03-01", "2027-04-10"))
  expect(early.status).toBe(409)
  expect(await early.text()).toContain("invoice_contract_inactive")
  const overlap = billed("2027-04-15", "2027-05-14")
  expect((await send("invoices", overlap)).status).toBe(200)
  const twice = await send("invoices", await issuing(overlap))
  expect(twice.status).toBe(409)
  expect(await twice.text()).toContain("invoice_contract_period_billed")
  expect((await issue(billed("2027-05-01", "2027-05-31"))).status).toBe("issued")
  await insert("contract_catalog_revisions", contractId, 2, contract(2, { status: "terminated" }))
  const terminated = await send("invoices", billed("2027-06-01", "2027-06-30"))
  expect(terminated.status).toBe(409)
  expect(await terminated.text()).toContain("invoice_contract_inactive")
})

test("固定額は別期間の合計でも超えられず、通貨と単価は契約の版に合わせる", async () => {
  const { send, issue, insert, issuing } = await setup()
  const biller = async (pricing: Json) => {
    const id = crypto.randomUUID()
    await insert("contract_catalog_revisions", id, 1, {
      id,
      expected_revision: 0,
      counterparty_id: customer.id,
      counterparty_role: "customer",
      owner_employee_id: null,
      status: "active",
      starts_on: "2027-04-01",
      ends_on: null,
      change: { type: "concluded" },
      pricing,
    })
    return (date: string, amount: number) =>
      invoice([line(amount)], {
        basis: {
          type: "contract",
          contract_id: id,
          contract_revision: 1,
          period: { starts_on: date, ends_on: date },
        },
      })
  }
  const fixed = await biller({ method: "fixed", currency: "JPY", amount_minor: 10000 })
  const draft = fixed("2027-05-01", 6000)
  expect((await send("invoices", draft)).status).toBe(200)
  await issue(fixed("2027-04-01", 5000))
  const conflict = await send("invoices", await issuing(draft))
  expect(conflict.status).toBe(409)
  expect(await conflict.text()).toContain("invoice_contract_amount_exceeded")
  expect((await issue(fixed("2027-06-01", 5000))).status).toBe("issued")
  const unit = await biller({ method: "unit", currency: "JPY", unit_minor: 1000, unit: "piece" })
  expect((await send("invoices", unit("2027-04-01", 1000))).status).toBe(200)
  const recurring = await biller({
    method: "recurring",
    currency: "JPY",
    amount_minor: 2000,
    interval: "monthly",
  })
  const second = recurring("2027-04-16", 1500)
  expect((await send("invoices", second)).status).toBe(200)
  await issue(recurring("2027-04-01", 1000))
  const excess = await send("invoices", await issuing(second))
  expect(excess.status).toBe(409)
  expect(await excess.text()).toContain("invoice_contract_amount_exceeded")
  expect((await issue(recurring("2027-04-16", 1000))).status).toBe("issued")
  expect((await issue(recurring("2027-05-01", 2000))).status).toBe("issued")
  const spans = recurring("2027-06-30", 1000)
  expect(
    (
      await send("invoices", {
        ...spans,
        basis: { ...spans.basis, period: { starts_on: "2027-06-30", ends_on: "2027-07-01" } },
      })
    ).status,
  ).toBe(409)
  const currency = await biller({ method: "fixed", currency: "USD", amount_minor: 10000 })
  for (const bad of [
    currency("2027-04-01", 900),
    unit("2027-04-01", 999),
    recurring("2027-04-01", 2001),
  ]) {
    const mismatch = await send("invoices", bad)
    expect(mismatch.status).toBe(409)
    expect(await mismatch.text()).toContain("invoice_contract_price_mismatch")
  }
})

test("契約の変更と解約を先に記録しても、効力の日までは前の額、後は新しい額、解約の後は断る", async () => {
  const { send, insert } = await setup()
  const id = crypto.randomUUID()
  const version = (revision: number, amount: number, change: Json, extra: Json = {}) =>
    insert("contract_catalog_revisions", id, revision, {
      id,
      expected_revision: revision - 1,
      counterparty_id: customer.id,
      counterparty_role: "customer",
      owner_employee_id: null,
      status: "active",
      starts_on: "2027-04-01",
      ends_on: "2028-03-31",
      change,
      pricing: {
        method: "recurring",
        currency: "JPY",
        amount_minor: amount,
        interval: "monthly",
      },
      ...extra,
    })
  const bill = async (revision: number, month: string, last: string, amount: number) => {
    const response = await send(
      "invoices",
      invoice([line(amount)], {
        basis: {
          type: "contract",
          contract_id: id,
          contract_revision: revision,
          period: { starts_on: month + "-01", ends_on: `${month}-${last}` },
        },
      }),
    )
    const text = await response.text()

    return response.status === 200 ? "ok" : (/invoice_contract_\w+/.exec(text)?.[0] ?? text)
  }
  await version(1, 2000, { type: "concluded" })
  await version(2, 3000, { type: "amended", effective_on: "2027-07-01" })
  expect(await bill(1, "2027-06", "30", 2000)).toBe("ok")
  expect(await bill(2, "2027-06", "30", 3000)).toBe("invoice_contract_inactive")
  expect(await bill(2, "2027-07", "31", 3000)).toBe("ok")
  expect(await bill(1, "2027-07", "31", 2000)).toBe("invoice_contract_inactive")
  await version(
    3,
    3000,
    { type: "terminated" },
    { status: "terminated", termination: { terminated_on: "2027-09-30" } },
  )
  expect(await bill(2, "2027-09", "30", 3000)).toBe("ok")
  expect(await bill(2, "2027-10", "31", 3000)).toBe("invoice_contract_inactive")
})

test("締結前の契約からは請求書を作れず、締結した後も締結前の版は指せない", async () => {
  const { send, insert } = await setup()
  const contractId = crypto.randomUUID()
  const contract = (revision: number, status: string, type: string) => ({
    id: contractId,
    expected_revision: revision - 1,
    counterparty_id: customer.id,
    owner_employee_id: null,
    status,
    starts_on: "2027-04-01",
    ends_on: "2028-03-31",
    change: { type },
  })
  const billed = (contract_revision: number) =>
    invoice([line(50000)], {
      basis: {
        type: "contract",
        contract_id: contractId,
        contract_revision,
        period: { starts_on: "2027-04-01", ends_on: "2027-04-30" },
      },
    })
  const refused = async (revision: number) => {
    const response = await send("invoices", billed(revision))
    return { status: response.status, text: await response.text() }
  }
  const inactive = { status: 409, text: expect.stringContaining("invoice_contract_inactive") }
  await insert("contract_catalog_revisions", contractId, 1, contract(1, "draft", "drafted"))
  expect(await refused(1)).toEqual(inactive)
  await insert("contract_catalog_revisions", contractId, 2, contract(2, "active", "concluded"))
  expect(await refused(1)).toEqual(inactive)
  expect((await send("invoices", billed(2))).status).toBe(200)
})

test("交付と入金は仕訳の下書きを同じバッチで作り、締めた期間の日付でも下書きは作り、計上は拒否する", async () => {
  const journal = ["journal:read", "journal:write", "journal:chart", "journal:close"]
  const api = await setup({
    features: "counterparty,organization,tax,invoice,journal",
    permissions: [...everything, ...journal],
    accounts: "receivable=130,revenue=400,tax=240,cash=100",
  })
  const { send, issue, issuing, db, call, fixture, person } = api
  const books = await prepareReview(fixture, call, "journal_review")
  const token = await seedSystemStepUpGrant(
    { database: db },
    person.accountId,
    new Date(fixture.context.env.NOW ?? Date.now()),
  )
  const ledger = (resource: string, body: unknown) =>
    call(
      `accounting/journals/${resource}`,
      body,
      undefined,
      undefined,
      "journal_review@1",
      person,
      undefined,
      {
        "x-system-step-up": token,
      },
    )
  const approvedEntry = async (resource: "entries" | "periods", id: string) => {
    const response = await call(`accounting/journals/${resource}?id=${id}`)
    const body = (await response.json()) as { data: Listed[] }
    const application = await books.submit(body.data[0]!.approval_payload!)
    await books.approve(application, 1)
    await books.approve(application, 2)
    return application.id
  }
  const missing = await send(
    "invoices",
    await (async () => {
      const draft = invoice()
      expect((await send("invoices", draft)).status).toBe(200)
      return issuing(draft)
    })(),
  )
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("journal_account_invalid")
  for (const [code, name, category] of [
    ["100", "Cash", "asset"],
    ["130", "Accounts receivable", "asset"],
    ["240", "Consumption tax received", "liability"],
    ["400", "Sales", "revenue"],
  ] as const) {
    expect(
      (
        await ledger("accounts", {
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
      ).status,
    ).toBe(200)
  }
  const april = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    period: { type: "month", month: "2027-04" },
    status: "open",
    pending: "close",
    change: { type: "close_requested" },
    reason: "Close April",
  }
  expect((await ledger("periods", april)).status).toBe(200)
  const closing = {
    ...april,
    expected_revision: 1,
    status: "closed",
    pending: null,
    change: { type: "closed", application_number: await approvedEntry("periods", april.id) },
    reason: "Approved",
  }
  expect((await ledger("periods", closing)).status).toBe(200)
  const issued = await issue(invoice([line(1005), line(1005), line(1050, "reduced_food")]))
  const drafts = async (record: string) =>
    (
      await db
        .prepare(
          "SELECT snapshot_json FROM journal_entry_revisions WHERE json_extract(snapshot_json, '$.source.record_id') = ?",
        )
        .bind(record)
        .all<{ snapshot_json: string }>()
    ).results.map((row) => JSON.parse(row.snapshot_json) as Json & { id: string })
  const [entry] = await drafts(issued.id)
  expect(entry).toMatchObject({
    status: "draft",
    entry_date: "2027-04-10",
    source: { context: "invoice", record_id: issued.id, revision: 2 },
    lines: [
      { side: "debit", account_code: "130", amount_minor: 3271 },
      { side: "credit", account_code: "400", amount_minor: 2010 },
      { side: "credit", account_code: "400", amount_minor: 1050 },
      { side: "credit", account_code: "240", amount_minor: 211, role: "tax" },
    ],
  })
  const posting: Json = {
    ...entry,
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: await approvedEntry("entries", entry!.id) },
    reason: "Approved",
  }
  for (const key of ["total_minor", "prepared_by", "approval", "tax_result"]) {
    delete posting[key]
  }
  const closed = await ledger("entries", posting)
  expect(closed.status).toBe(409)
  expect(await closed.text()).toContain("journal_period_closed")
  const paid = payment(3271, [{ invoice_id: issued.id, amount_minor: 3271 }])
  expect((await send("payments", paid)).status).toBe(200)
  expect(await drafts(paid.id)).toMatchObject([
    {
      status: "draft",
      entry_date: "2027-05-10",
      source: { context: "invoice_payment", record_id: paid.id, revision: 1 },
      lines: [
        { side: "debit", account_code: "100", amount_minor: 3271 },
        { side: "credit", account_code: "130", amount_minor: 3271 },
      ],
    },
  ])
  const released = {
    ...paid,
    expected_revision: 1,
    allocations: [],
    change: { type: "reallocated" },
  }
  expect((await send("payments", released)).status).toBe(200)
  expect(await drafts(paid.id)).toHaveLength(1)
  const refunded = {
    id: crypto.randomUUID(),
    refunded_on: "2027-05-11",
    amount_minor: 100,
    status: "active",
    method: "cash",
    reference: null,
  }
  expect(
    (
      await send("payments", {
        ...released,
        expected_revision: 2,
        change: { type: "refunded" },
        refunds: [refunded],
      })
    ).status,
  ).toBe(200)
  expect(await drafts(paid.id + ":" + refunded.id)).toMatchObject([
    {
      source: { context: "invoice_refund", revision: 3 },
      entry_date: "2027-05-11",
      lines: [
        { side: "credit", account_code: "100", amount_minor: 100 },
        { side: "debit", account_code: "130", amount_minor: 100 },
      ],
    },
  ])

  const may = invoice([line(100)], { issued_on: "2027-05-01" })
  await issue(may)
  const [mayEntry] = await drafts(may.id)
  const posted: Json = {
    ...mayEntry,
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: await approvedEntry("entries", mayEntry!.id) },
    reason: "Approved",
  }
  for (const key of ["total_minor", "prepared_by", "approval", "tax_result"]) {
    delete posted[key]
  }
  const postedResult = await ledger("entries", posted)
  expect(postedResult.status, await postedResult.clone().text()).toBe(200)
  const cancelled = {
    ...may,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: await api.approved(may.id) },
  }
  const voidKey = crypto.randomUUID()
  const response = await send("invoices", cancelled, { key: voidKey })
  expect(response.status, await response.clone().text()).toBe(200)
  expect((await send("invoices", cancelled, { key: voidKey })).status).toBe(200)
  expect((await drafts(may.id)).filter((item) => item.corrects)).toMatchObject([
    {
      source: { context: "invoice_void", record_id: may.id, revision: 3 },
      corrects: { kind: "reversal", entry_id: mayEntry!.id },
      status: "draft",
      lines: [
        { side: "credit", account_code: "130", amount_minor: 110 },
        { side: "debit", account_code: "400", amount_minor: 100 },
        { side: "debit", account_code: "240", amount_minor: 10 },
      ],
    },
  ])
  const broken = await setup({
    features: "counterparty,organization,tax,invoice,journal",
    accounts: "receivable=130",
  })
  const draft = invoice()
  expect((await broken.send("invoices", draft)).status).toBe(200)
  const unavailable = await broken.send("invoices", await broken.issuing(draft))
  expect(unavailable.status).toBe(503)
  expect(await unavailable.text()).toContain("invoice_journal_unavailable")
  expect((await broken.call(root)).status).toBe(200)
})

test("送る相手の連絡先は取引先の主体の使える連絡先の版に限り、交付した版で固定し、受け手の名称は写しのまま持つ", async () => {
  const { send, listed, issuing, call, db, person } = await setup({
    features: "counterparty,organization,person,affiliation,contact,tax,invoice",
    permissions: [
      ...everything,
      "person:read",
      "affiliation:read",
      "contact:read",
      "contact:write",
    ],
  })
  const contactOf = (organizationId: string, extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    owner: { type: "organization", organization_id: organizationId },
    channel: { type: "email", address: "you@example.com" },
    purpose: "billing",
    valid_from: null,
    valid_until: null,
    marketing_email: null,
    status: "active",
    reason: "Billing address",
    ...extra,
  })
  const billing = contactOf(customer.id)
  expect((await call("external/contacts", billing)).status).toBe(200)
  // 記録の無い連絡先、別の組織の連絡先、交付の日に有効でない連絡先は指せない。
  const draft = invoice([line(10000)], { contact: { id: billing.id, revision: 1 } })
  const missing = await send("invoices", {
    ...draft,
    id: crypto.randomUUID(),
    contact: { id: crypto.randomUUID(), revision: 1 },
  })
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("invoice_contact_mismatch")
  const unrecorded = await send("invoices", {
    ...draft,
    id: crypto.randomUUID(),
    counterparty: { ...counterparty, id: crypto.randomUUID() },
  })
  expect(unrecorded.status).toBe(404)
  expect(await unrecorded.text()).toContain("counterparty_not_found")
  const expired = contactOf(customer.id, { valid_until: "2027-04-01" })
  expect((await call("external/contacts", expired)).status).toBe(200)
  const lapsed = await send("invoices", {
    ...draft,
    id: crypto.randomUUID(),
    contact: { id: expired.id, revision: 1 },
  })
  expect(lapsed.status).toBe(409)
  const other = await recordExternalOrganization(db, person.accountId)
  const elsewhere = contactOf(other.id)
  expect((await call("external/contacts", elsewhere)).status).toBe(200)
  const foreign = await send("invoices", {
    ...draft,
    id: crypto.randomUUID(),
    contact: { id: elsewhere.id, revision: 1 },
  })
  expect(foreign.status).toBe(409)
  expect(await foreign.text()).toContain("invoice_contact_mismatch")
  expect(await send("invoices", draft).then((response) => response.status)).toBe(200)
  expect(await listed(draft.id)).toMatchObject({
    counterparty: { name: customer.name },
    contact: { id: billing.id, revision: 1 },
  })
  // 連絡先に版が足されたら、古い版を指したままの交付は拒否する。
  expect(
    (
      await call("external/contacts", {
        ...billing,
        expected_revision: 1,
        channel: { type: "email", address: "billing@example.com" },
        reason: "Moved",
      })
    ).status,
  ).toBe(200)
  const stale = await send("invoices", await issuing(draft))
  expect(stale.status).toBe(409)
  const revised = {
    ...draft,
    expected_revision: 1,
    contact: { id: billing.id, revision: 2 },
    change: { type: "revised" },
    reason: "New address",
  }
  expect((await send("invoices", revised)).status).toBe(200)
  expect((await send("invoices", await issuing(revised))).status).toBe(200)
  const issued = await listed(draft.id)
  expect(issued).toMatchObject({ status: "issued", contact: { id: billing.id, revision: 2 } })
  // 交付した版の連絡先はデータベースも変えさせない。
  const stored = await db
    .prepare("SELECT snapshot_json FROM invoice_revisions WHERE record_id = ? AND revision = 3")
    .bind(draft.id)
    .first<{ snapshot_json: string }>()
  const snapshot = JSON.parse(stored!.snapshot_json) as Json
  await expect(
    db
      .prepare(
        "INSERT INTO invoice_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) SELECT record_id, 4, actor_account_id, 'request', ?, recorded_at, ? FROM invoice_revisions WHERE record_id = ? AND revision = 3",
      )
      .bind(
        crypto.randomUUID(),
        JSON.stringify({
          ...snapshot,
          expected_revision: 3,
          contact: { id: crypto.randomUUID(), revision: 1 },
          status: "voided",
          change: { type: "voided", application_number: 1 },
        }),
        draft.id,
      )
      .run(),
  ).rejects.toThrow(/invoice_content_changed/)
  // 請求書が指す連絡先と取引先は消せず、どの記録も指さない連絡先は消せる。
  expect(await deleteRecord(call, `external/contacts/${billing.id}`, 2)).toMatchObject({
    status: 409,
    error: "contact_referenced",
  })
  expect(await deleteRecord(call, `external/counterparties/${customer.id}`, 1)).toMatchObject({
    status: 409,
    error: "counterparty_referenced",
  })
  expect((await deleteRecord(call, `external/contacts/${elsewhere.id}`, 1)).status).toBe(200)
  // 連絡先の機能が無効か参照の権限が無ければ、連絡先を指す請求書は作らない。
  const without = await setup({ permissions: everything })
  const forbidden = await without.send("invoices", {
    ...invoice(),
    contact: { id: billing.id, revision: 1 },
  })
  expect(forbidden.status).toBe(403)
  expect(await forbidden.text()).toContain("contact_reference_forbidden")
})

test("台帳の権限のない承認者が交付と取消で申請した版の明細だけを読み、判断した承認で確定できる", async () => {
  const { send, listed, call, fixture, review, person, db } = await setup()
  const first = fixture.people[1]!
  const outsider = fixture.people[3]!
  await grantPermissions(db, outsider.accountId, ["application:read:all"])
  const draft = invoice([line(1450, "standard", { description: "Consulting" })])
  expect((await send("invoices", draft)).status).toBe(200)
  const original = (await listed(draft.id)).approval_payload!
  const issue = await review.submit(original)
  const open = (number: number, revision = 1, who = first, configured = procedure) =>
    call(
      `${root}/${draft.id}/revisions/${revision}/approval-lines?application_number=${number}`,
      undefined,
      undefined,
      undefined,
      configured,
      who,
    )
  expect((await call(root, undefined, undefined, undefined, procedure, first)).status).toBe(403)
  expect((await open(issue.id, 1, person)).status).toBe(404)
  expect((await open(issue.id, 1, outsider)).status).toBe(404)
  expect((await open(issue.id, 1, first, "invoice_review@2")).status).toBe(404)
  const wrong = await review.submit({ ...original, invoice_terms: "{}" })
  expect((await open(wrong.id)).status).toBe(404)
  const response = await open(issue.id)
  expect(response.status, await response.clone().text()).toBe(200)
  expect(response.headers.get("cache-control")).toContain("no-store")
  const lines = [
    {
      description: "Consulting",
      quantity: 1,
      unit_minor: 1450,
      discount_minor: 0,
      amount_minor: 1450,
      tax: { category: "standard" },
    },
  ]
  expect(await response.json()).toEqual({
    id: draft.id,
    revision: 1,
    application_number: issue.id,
    lines,
  })
  await review.approve(issue, 1)
  await review.approve(issue, 2)
  const issued = {
    ...draft,
    expected_revision: 1,
    status: "issued",
    change: { type: "issued", application_number: issue.id },
    reason: "Approved",
  }
  expect((await send("invoices", issued)).status).toBe(200)
  const payload = (await listed(draft.id)).approval_payload!
  const voiding = await review.submit(payload)
  expect((await open(issue.id, 2)).status).toBe(404)
  expect((await open(voiding.id)).status).toBe(404)
  const forged = await call(
    review.applications,
    { template_code: "invoice_review", payload },
    undefined,
    undefined,
    procedure,
    outsider,
  )
  expect(forged.status).toBe(201)
  const forgedId = ((await forged.json()) as { id: number }).id
  expect((await open(forgedId, 2)).status).toBe(404)
  // 取消の申請者が将来の割当を持つだけなら、承認者へ明細を開示しない。
  const future = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?1,'custom:' || ?1,'custom','Example',0,0)",
      )
      .bind(future),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,?)")
      .bind(crypto.randomUUID(), outsider.accountId, future, Date.UTC(2099, 0, 1)),
    db
      .prepare(
        "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?1,'invoice:read'),(?1,'invoice:write')",
      )
      .bind(future),
  ])
  expect((await open(forgedId, 2)).status).toBe(404)
  expect(await (await open(voiding.id, 2)).json()).toEqual({
    id: draft.id,
    revision: 2,
    application_number: voiding.id,
    lines,
  })
  await review.approve(voiding, 1)
  await review.approve(voiding, 2)
  expect(
    (
      await send("invoices", {
        ...issued,
        expected_revision: 2,
        status: "voided",
        change: { type: "voided", application_number: voiding.id },
      })
    ).status,
  ).toBe(200)
  expect((await open(issue.id)).status).toBe(200)
  const audit = await db
    .prepare(
      "SELECT actor_account_id,target_id,metadata_json FROM system_audit_events WHERE action='invoice.approval_lines.read' ORDER BY rowid",
    )
    .all<{ actor_account_id: string; target_id: string; metadata_json: string }>()
  expect(
    audit.results.map((row) => ({ ...row, metadata_json: JSON.parse(row.metadata_json) })),
  ).toMatchObject(
    [issue, voiding, issue].map((application) => ({
      actor_account_id: first.accountId,
      target_id: draft.id,
      metadata_json: { applicationNumber: application.id, revision: application === issue ? 1 : 2 },
    })),
  )
  expect(JSON.stringify(audit.results)).not.toContain("Consulting")
})

test("判断の資格を確かめた後でも閲覧の監査までに取り下げられた申請の明細は返さない", async () => {
  const { send, listed, call, fixture, review, person, db } = await setup()
  const draft = invoice()
  expect((await send("invoices", draft)).status).toBe(200)
  const issue = await review.submit((await listed(draft.id)).approval_payload!)
  let withdrawn = false
  fixture.context.env.DB = interruptLocalD1(db, /insert into "?system_audit_events/i, async () => {
    const response = await call(
      `${review.applications}/${issue.id}`,
      undefined,
      undefined,
      undefined,
      undefined,
      person,
      undefined,
      {},
      "DELETE",
    )
    withdrawn = response.ok
  })
  const open = () =>
    call(
      `${root}/${draft.id}/revisions/1/approval-lines?application_number=${issue.id}`,
      undefined,
      undefined,
      undefined,
      procedure,
      fixture.people[1]!,
    )
  const result = await open()
  fixture.context.env.DB = db
  expect(withdrawn).toBe(true)
  expect(result.status).toBe(503)
  expect(await result.text()).not.toContain("Service")
  expect((await open()).status).toBe(404)
  expect(
    await db
      .prepare(
        "SELECT COUNT(*) AS n FROM system_audit_events WHERE action='invoice.approval_lines.read'",
      )
      .first("n"),
  ).toBe(0)
})

test("請求予定三回の二回目だけを取り消し、再送後も未請求にその回だけが戻る", async () => {
  const api = await setup({ features: "counterparty,organization,tax,invoice,billing" })
  await grantPermissions(api.db, api.person.accountId, ["billing:read", "billing:write"])
  const plans = "accounting/billing-plans"
  const id = crypto.randomUUID()
  const lines = [1, 2, 3].map((number) => ({
    number,
    billing_on: "2026-0" + number + "-10",
    due_on: "2026-0" + number + "-28",
    amount_minor: 10000,
    status: "planned",
    billed_on: null,
    reference: null,
  }))
  const record = {
    id,
    expected_revision: 0,
    name: "Service",
    basis: null,
    counterparty,
    currency: "JPY",
    price_basis: "exclusive",
    total_minor: 30000,
    lines,
    change: { type: "planned" },
    reason: "Plan",
  }
  expect((await api.call(plans, record)).status).toBe(200)
  const list = async (query = "") => (await api.call(plans + "?view=unbilled" + query)).json()
  expect(await list("&limit=1&offset=1")).toMatchObject({ data: [{ number: 2 }], next_offset: 2 })
  const drafts = lines.map((item) =>
    invoice(
      [
        line(10000, "standard", {
          tax: {
            category: "standard",
            taxed_on: item.billing_on,
            date_basis: "delivery",
            transitional: null,
          },
        }),
      ],
      {
        issued_on: item.billing_on,
        due_on: item.due_on,
        billing_plan: { id, revision: item.number, line: item.number },
        number: "S-" + item.number,
      },
    ),
  )
  for (const draft of drafts) {
    await api.issue(draft)
  }
  expect(await list()).toMatchObject({ data: [] })
  const second = drafts[1]!
  const cancel = {
    ...second,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: await api.approved(second.id) },
  }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await api.send("invoices", cancel, { key })).json()).toEqual({
      id: second.id,
      revision: 3,
    })
  }
  expect(await list()).toMatchObject({
    data: [
      { billing_plan: { id, revision: 5, line: 2 }, billing_on: "2026-02-10", amount_minor: 10000 },
    ],
  })
  expect(await list("&billing_by=2026-02-09")).toMatchObject({ data: [] })
})

test("予定を指す請求書は権限と承認した版を守り、交付と取消だけが予定を動かす", async () => {
  const features = "counterparty,organization,tax,invoice,billing"
  const api = await setup({ features })
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Service",
    basis: null,
    counterparty,
    currency: "JPY",
    price_basis: "exclusive",
    total_minor: 10000,
    lines: [
      {
        number: 1,
        billing_on: null,
        due_on: null,
        amount_minor: 10000,
        status: "planned",
        billed_on: null,
        reference: null,
      },
    ],
    change: { type: "planned" },
    reason: "Plan",
  }
  const link = { id: record.id, revision: 1, line: 1 }
  const issuedOn = "2026-04-10"
  const draft = invoice(
    [
      line(10000, "standard", {
        tax: {
          category: "standard",
          taxed_on: issuedOn,
          date_basis: "delivery",
          transitional: null,
        },
      }),
    ],
    {
      issued_on: issuedOn,
      due_on: "2026-05-31",
      billing_plan: link,
      number: "INV-1",
    },
  )
  const reader = api.fixture.people[3]!
  await grantPermissions(api.db, reader.accountId, [
    "invoice:read",
    "invoice:write",
    "billing:read",
    "tax:read",
    "counterparty:read",
  ])
  const plans = "accounting/billing-plans"
  const currentPlan = async () => (await api.call(`${plans}?id=${record.id}`)).json()
  const save = (body: Json, key?: string) => api.send("invoices", body, { key })
  expect((await save(draft)).status).toBe(403)
  await grantPermissions(api.db, api.person.accountId, ["billing:read", "billing:write"])
  expect((await api.call(root, draft, undefined, features.replace(",billing", ""))).status).toBe(
    403,
  )
  expect((await save(draft)).status).toBe(409)
  expect((await api.call(plans, record)).status).toBe(200)
  expect((await save(draft)).status).toBe(200)
  const listing = await api.listed(draft.id)
  expect(JSON.parse(String(listing.approval_payload!.invoice_terms))).toMatchObject({
    billing_plan: link,
  })
  const issued = await api.issuing(draft)
  expect((await api.call(root, issued, undefined, undefined, procedure, reader)).status).toBe(403)
  expect((await save({ ...issued, billing_plan: undefined })).status).toBe(409)
  expect((await save({ ...issued, billing_plan: { ...link, line: 2 } })).status).toBe(409)
  expect(await currentPlan()).toMatchObject({ data: [{ revision: 1, billed_minor: 0 }] })
  // 請求書を読み、予定を照合するまでの間に同じ交付が確定しても、その結果を返す。
  const key = crypto.randomUUID()
  const first = await concurrentRetry(
    api.fixture.context.env,
    RecordInvoice.prototype,
    /from "billing_plan_revisions"/i,
    () => save(issued, key),
  )
  expect(await first.json()).toMatchObject({ id: draft.id, revision: 2 })
  expect((await save(issued, key)).status).toBe(200)
  expect((await save({ ...issued, reason: "Changed" }, key)).status).toBe(409)
  expect(await currentPlan()).toMatchObject({
    data: [
      { revision: 2, fully_billed: true, lines: [{ invoice_id: draft.id, reference: "INV-1" }] },
    ],
  })
  const reopen = await api.call(plans, {
    ...record,
    expected_revision: 2,
    change: { type: "reopened" },
  })
  expect(reopen.status).toBe(409)
  expect(await reopen.text()).toContain("billing_plan_invoice_fixed")
  const cancel = {
    ...draft,
    expected_revision: 2,
    status: "voided",
    change: { type: "voided", application_number: await api.approved(draft.id) },
  }
  expect((await api.call(root, cancel, undefined, undefined, procedure, reader)).status).toBe(403)
  const voidKey = crypto.randomUUID()
  const cancelled = await concurrentRetry(
    api.fixture.context.env,
    RecordInvoice.prototype,
    /from "billing_plan_revisions"/i,
    () => save(cancel, voidKey),
  )
  for (const response of [cancelled, await save(cancel, voidKey)]) {
    expect(await response.json()).toEqual({ id: draft.id, revision: 3 })
  }
  expect(await currentPlan()).toMatchObject({
    data: [{ revision: 3, fully_billed: false, billed_minor: 0, lines: record.lines }],
  })
  const audit = await api.db
    .prepare(
      "SELECT count(*) FROM system_audit_events WHERE action='billing_plan.record.saved' AND target_id=?",
    )
    .bind(record.id)
    .first<number>("count(*)")
  expect(audit).toBe(3)
  // 予定の変更を交付の保存直前に割り込ませる。請求書の版、交付の番号、予定が片方だけ進まない。
  const next = {
    ...draft,
    id: crypto.randomUUID(),
    number: "INV-2",
    billing_plan: { ...link, revision: 3 },
  }
  expect((await save(next)).status).toBe(200)
  const retry = await api.issuing(next)
  api.fixture.context.env.DB = interruptLocalD1(
    api.db,
    /insert into "invoice_revisions"/i,
    async () => {
      const changed = await api.call(plans, {
        ...record,
        name: "Revised",
        expected_revision: 3,
        change: { type: "revised" },
      })
      expect(changed.status).toBe(200)
    },
  )
  const conflict = await save(retry)
  api.fixture.context.env.DB = api.db
  expect(conflict.status).toBe(409)
  expect(await conflict.text()).toContain("billing_plan_revision_conflict")
  expect(await api.listed(next.id)).toMatchObject({ status: "draft", issue: null, revision: 1 })
  expect(await currentPlan()).toMatchObject({ data: [{ revision: 4, billed_minor: 0 }] })
})

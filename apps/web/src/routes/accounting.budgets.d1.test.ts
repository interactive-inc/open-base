import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ApplicationError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { ReadPostedAccountTotals } from "@open-base/core/accounting/journal/interface/queries/read-posted-account-totals"
import { ReadJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"

const budgets = "accounting/budgets"
const journals = "accounting/journals"
const budgetProcedure = "budget_review@1"
const journalProcedure = "journal_review@1"
const everything = [
  "budget:read",
  "budget:write",
  "journal:read",
  "journal:write",
  "journal:chart",
  "journal:close",
]

type Json = Record<string, unknown>
type Listed = Json & { id: string; revision: number; approval_payload: Json | null }

const account = (code: string, name: string, category: string) => ({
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
const cash = account("100", "Cash", "asset")
const sales = account("400", "Sales", "revenue")
const supplies = account("500", "Supplies", "expense")

const budget = (extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "Fiscal 2027 budget",
  fiscal_year: { starts_month: "2027-04", ends_month: "2028-03" },
  scope: { kind: "company" } as Json,
  lines: [
    { account_id: sales.id, month: "2027-04", amount_yen: 1000000 },
    { account_id: sales.id, month: "2027-05", amount_yen: 1200000 },
    { account_id: supplies.id, month: "2027-04", amount_yen: 50000 },
  ],
  change: { type: "drafted" } as Json,
  reason: "Plan the year",
  ...extra,
})

const line = (side: "debit" | "credit", code: string, amount: number) => ({
  side,
  account_code: code,
  sub_account_code: null,
  amount_minor: amount,
  role: "amount",
  tax: null,
  memo: null,
})
const entry = (date: string, debit: string, credit: string, amount: number) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  entry_date: date,
  description: "Monthly activity",
  counterparty: null,
  lines: [line("debit", debit, amount), line("credit", credit, amount)],
  tax: null,
  source: null,
  corrects: null,
  evidence: [],
  status: "draft",
  change: { type: "drafted" },
  reason: "Record",
})

async function setup(features = "journal,budget", permissions = everything) {
  const api = await employedApiFixture("/", features, permissions, 0)
  const now = new Date(api.fixture.context.env.NOW ?? Date.now())
  const token = await seedSystemStepUpGrant({ database: api.db }, api.person.accountId, now)
  const journalReview = await prepareReview(api.fixture, api.call, "journal_review")
  const budgetReview = await prepareReview(api.fixture, api.call, "budget_review")
  type Options = { key?: string; procedure?: string | undefined }
  const send = (body: unknown, options: Options = {}) =>
    api.call(
      budgets,
      body,
      options.key,
      undefined,
      "procedure" in options ? options.procedure : budgetProcedure,
    )
  const read = async <T = Json>(path: string) => {
    const response = await api.call(path)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  const listed = async (id: string) =>
    (await read<{ data: Listed[] }>(`${budgets}?id=${id}`)).data[0]!
  const ledger = (resource: string, body: unknown) =>
    api.call(
      `${journals}/${resource}`,
      body,
      undefined,
      undefined,
      journalProcedure,
      undefined,
      undefined,
      {
        "x-system-step-up": token,
      },
    )
  const journalApproved = async (resource: "entries" | "periods", id: string) => {
    const body = await read<{ data: Listed[] }>(`${journals}/${resource}?id=${id}`)
    const application = await journalReview.submit(body.data[0]!.approval_payload!)
    await journalReview.approve(application, 1)
    await journalReview.approve(application, 2)
    return application.id
  }
  /** 下書きの最新の版を申請し、本人以外の二人が承認する。 */
  const approved = async (id: string) => {
    const current = await listed(id)
    const application = await budgetReview.submit(current.approval_payload!)
    await budgetReview.approve(application, 1)
    await budgetReview.approve(application, 2)
    return application.id
  }
  const confirm = async (draft: Json, revision: number) =>
    send({
      ...draft,
      expected_revision: revision,
      change: { type: "confirmed", application_number: await approved(draft.id as string) },
      reason: "Approved",
    })
  const register = async () => {
    for (const item of [cash, sales, supplies]) {
      expect((await ledger("accounts", item)).status).toBe(200)
    }
  }
  const post = async (draft: Json) => {
    expect((await ledger("entries", draft)).status).toBe(200)
    const posted = await ledger("entries", {
      ...draft,
      expected_revision: 1,
      status: "posted",
      change: {
        type: "posted",
        application_number: await journalApproved("entries", draft.id as string),
      },
      reason: "Approved",
    })
    expect(posted.status).toBe(200)
  }
  const close = async (month: string) => {
    const request = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      period: { type: "month", month },
      status: "open",
      pending: "close",
      change: { type: "close_requested" },
      reason: `Close ${month}`,
    }
    expect((await ledger("periods", request)).status).toBe(200)
    const closed = await ledger("periods", {
      ...request,
      expected_revision: 1,
      status: "closed",
      pending: null,
      change: { type: "closed", application_number: await journalApproved("periods", request.id) },
      reason: "Approved",
    })
    expect(closed.status).toBe(200)
    return request
  }
  return {
    ...api,
    send,
    read,
    listed,
    approved,
    confirm,
    register,
    post,
    close,
    ledger,
    journalApproved,
  }
}

test("予算は仕訳の機能を前提にし、予算と仕訳の参照の権限を確かめる", async () => {
  const off = await employedApiFixture("/", "budget", everything, 0)
  expect((await off.call(budgets)).status).toBe(404)
  const reader = await employedApiFixture("/", "journal,budget", ["budget:read", "journal:read"], 0)
  expect((await reader.call(budgets)).status).toBe(200)
  expect((await reader.call(budgets, budget())).status).toBe(403)
  const blind = await setup("journal,budget", ["budget:read", "budget:write"])
  const forbidden = await blind.send(budget())
  expect(forbidden.status).toBe(403)
  expect(await forbidden.text()).toContain("journal_reference_forbidden")
})

test("下書きは取り消していない科目だけを指し、重なる年度を拒否し、再送は同じ版を返す", async () => {
  const { send, register, listed, ledger, read } = await setup()
  await register()
  const expires = { ...account("780", "Former", "expense"), valid_until: "2027-04-01" }
  expect((await ledger("accounts", expires)).status).toBe(200)
  expect(
    (await send(budget({ lines: [{ account_id: expires.id, month: "2027-04", amount_yen: 1 }] })))
      .status,
  ).toBe(409)
  const unknown = await send(
    budget({ lines: [{ account_id: crypto.randomUUID(), month: "2027-04", amount_yen: 1 }] }),
  )
  expect(unknown.status).toBe(409)
  expect(await unknown.text()).toContain("budget_account_unavailable")
  const outside = await send(
    budget({ lines: [{ account_id: sales.id, month: "2028-04", amount_yen: 1 }] }),
  )
  expect(outside.status).toBe(400)
  const draft = budget()
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await send(draft, { key })).json()).toEqual({ id: draft.id, revision: 1 })
  }
  expect((await send({ ...draft, title: "Other" }, { key })).status).toBe(409)
  const overlap = await send(
    budget({ fiscal_year: { starts_month: "2027-10", ends_month: "2028-09" }, lines: [] }),
  )
  expect(overlap.status).toBe(409)
  expect(await overlap.text()).toContain("budget_period_taken")
  expect(await listed(draft.id)).toMatchObject({
    status: "draft",
    total_yen: 2250000,
    confirmation: null,
    approval_payload: {
      budget_action: "confirm",
      budget_record_id: draft.id,
      budget_record_revision: 1,
    },
  })
  const filtered = await read<{ data: Json[] }>(`${budgets}?month=2028-03&status=draft`)
  expect(filtered.data.map((row) => row.id)).toEqual([draft.id])
  expect((await read<{ data: Json[] }>(`${budgets}?month=2028-04`)).data).toEqual([])
  const stale = await send({ ...draft, expected_revision: 1, title: "Revised" })
  expect(stale.status).toBe(200)
  expect((await send({ ...draft, expected_revision: 1, title: "Stale" })).status).toBe(409)
  // 取り消した科目を指す版は足せない。
  const voided = await ledger("accounts", {
    ...supplies,
    expected_revision: 1,
    status: "voided",
    change: { type: "voided" },
    reason: "Retire",
  })
  expect(voided.status).toBe(200)
  const after = await send({ ...draft, expected_revision: 2, title: "After void" })
  expect(after.status).toBe(409)
  expect(await after.text()).toContain("budget_account_unavailable")
})

test("確定は直前の下書きの版を本人以外が承認したときだけで、補正は承認まで前の確定の版を残す", async () => {
  const { send, register, listed, approved, confirm, read, call } = await setup()
  await register()
  const draft = budget()
  expect((await send(draft)).status).toBe(200)
  const unconfigured = await send(
    { ...draft, expected_revision: 1, change: { type: "confirmed", application_number: 1 } },
    { procedure: undefined },
  )
  expect(unconfigured.status).toBe(503)
  // 承認を受けた後に下書きを直すと、その承認では確定できない。
  const early = await approved(draft.id)
  expect((await send({ ...draft, expected_revision: 1, title: "Revised" })).status).toBe(200)
  const revised = { ...draft, title: "Revised" }
  const stale = await send({
    ...revised,
    expected_revision: 2,
    change: { type: "confirmed", application_number: early },
  })
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("budget_approval_invalid")
  const changed = await send({
    ...revised,
    title: "Changed while confirming",
    expected_revision: 2,
    change: { type: "confirmed", application_number: await approved(draft.id) },
  })
  expect(changed.status).toBe(409)
  expect((await confirm(revised, 2)).status).toBe(200)
  expect(await listed(draft.id)).toMatchObject({
    revision: 3,
    status: "confirmed",
    confirmation: { revision: 3, organization_unit: null },
    approval_payload: null,
  })
  const amendment = {
    ...revised,
    expected_revision: 3,
    lines: [...revised.lines, { account_id: supplies.id, month: "2027-05", amount_yen: 60000 }],
    reason: "Amend for new hires",
  }
  expect((await send(amendment)).status).toBe(200)
  expect(await listed(draft.id)).toMatchObject({
    revision: 4,
    status: "draft",
    confirmation: { revision: 3 },
  })
  const cancel = await send({ ...amendment, expected_revision: 4, change: { type: "cancelled" } })
  expect(cancel.status).toBe(409)
  expect((await confirm(amendment, 4)).status).toBe(200)
  expect(await listed(draft.id)).toMatchObject({
    confirmation: { revision: 5 },
    total_yen: 2310000,
  })
  const path = `${budgets}/${draft.id}/variance`
  expect(await read(`${path}?compare_revision=3`)).toMatchObject({
    changes: {
      base_revision: 3,
      delta_yen: 60000,
      lines: [{ account_id: supplies.id, month: "2027-05", before_yen: 0, after_yen: 60000 }],
    },
  })
  expect(await read(`${path}?revision=3&compare_revision=5`)).toMatchObject({
    changes: { delta_yen: -60000 },
  })
  expect((await call(`${path}?compare_revision=4`)).status).toBe(409)
  expect((await call(`${path}?descendants_on=2027-04-10`)).status).toBe(409)
})

test("確定していない予算だけを取り消し、取り消した予算には版を足さず、データベースも版の書き換えを拒否する", async () => {
  const { send, register, db } = await setup()
  await register()
  const draft = budget()
  expect((await send(draft)).status).toBe(200)
  const changed = await send({
    ...draft,
    expected_revision: 1,
    lines: [],
    change: { type: "cancelled" },
  })
  expect(changed.status).toBe(409)
  expect(
    (await send({ ...draft, expected_revision: 1, change: { type: "cancelled" } })).status,
  ).toBe(200)
  expect((await send({ ...draft, expected_revision: 2 })).status).toBe(409)
  // 取り消した予算の年度には新しい予算を立てられる。
  expect((await send(budget())).status).toBe(200)
  await expect(db.prepare("UPDATE budget_revisions SET recorded_at = 'x'").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  const row = await db
    .prepare("SELECT * FROM budget_revisions WHERE record_id = ? AND revision = 1")
    .bind(draft.id)
    .first<Record<string, string>>()
  const snapshot = JSON.parse(row!.snapshot_json!) as Json
  const insert = (id: string, revision: number, value: Json) =>
    db
      .prepare(
        "INSERT INTO budget_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        id,
        revision,
        row!.actor_account_id!,
        "r",
        crypto.randomUUID(),
        row!.recorded_at!,
        JSON.stringify(value),
      )
      .run()
  const fresh = crypto.randomUUID()
  const base = {
    ...snapshot,
    id: fresh,
    fiscal_year: { starts_month: "2029-04", ends_month: "2030-03" },
    lines: [],
    total_yen: 0,
  }
  await expect(insert(fresh, 1, { ...base, total_yen: 5 })).rejects.toThrow(/budget_lines/)
  await expect(
    insert(fresh, 1, {
      ...base,
      lines: [{ account_id: sales.id, month: "2029-03", amount_yen: 1 }],
      total_yen: 1,
    }),
  ).rejects.toThrow(/budget_lines/)
  expect((await insert(fresh, 1, base)).success).toBe(true)
  await expect(
    insert(fresh, 2, {
      ...base,
      expected_revision: 1,
      title: "Changed",
      status: "confirmed",
      change: { type: "confirmed", application_number: 1 },
      confirmation: { revision: 2, application_number: 1, organization_unit: null },
    }),
  ).rejects.toThrow(/budget_not_draft/)
  await expect(
    insert(fresh, 2, {
      ...base,
      expected_revision: 1,
      fiscal_year: { starts_month: "2029-05", ends_month: "2030-03" },
    }),
  ).rejects.toThrow(/budget_fixed/)
})

test("組織の単位の予算は確定する日の組織の単位の版を固定し、その単位に帰属する仕訳だけを集計する", async () => {
  const { send, register, confirm, listed, db, read, call, fixture, post, close, ledger } =
    await setup()
  await register()
  const { organizationUnitId: unit } = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const missing = await send(
    budget({ scope: { kind: "organization", organization_id: crypto.randomUUID() } }),
  )
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("budget_organization_unavailable")
  const draft = budget({ scope: { kind: "organization", organization_id: unit } })
  expect((await send(draft)).status).toBe(200)
  // 会社全体の予算とは重ならない。
  expect((await send(budget())).status).toBe(200)
  expect((await confirm(draft, 1)).status).toBe(200)
  const listedUnit = await listed(draft.id)
  expect(listedUnit).toMatchObject({
    status: "confirmed",
    confirmation: { revision: 2, organization_unit: { id: unit } },
  })
  const fixed = (listedUnit.confirmation as { organization_unit: Json }).organization_unit
  expect(fixed).toMatchObject({
    period_revision: expect.any(Number),
    organization_revision: expect.any(Number),
  })
  const variance = await call(`${budgets}/${draft.id}/variance`)
  expect(variance.status).toBe(409)
  expect(await variance.text()).toContain("budget_actuals_unattributed")
  const sale = { ...entry("2027-04-10", cash.code, sales.code, 300), organization_id: unit }
  expect((await ledger("entries", { ...sale, organization_id: crypto.randomUUID() })).status).toBe(
    409,
  )
  await post(sale)
  await post(entry("2027-04-12", cash.code, sales.code, 800))
  await close("2027-04")
  const compared = await read<{ accounts: Json[] }>(`${budgets}/${draft.id}/variance`)
  expect(compared.accounts[0]).toMatchObject({ actual_yen: 300 })
  expect(await read(`${budgets}/${draft.id}/variance?descendants_on=2027-04-10`)).toMatchObject({
    organization_scope: { on: "2027-04-10", unit_count: 1, revision: expect.any(Number) },
    accounts: [expect.objectContaining({ actual_yen: 300 }), expect.anything()],
  })
  expect((await read<{ data: Json[] }>(`${budgets}?scope=organization`)).data).toHaveLength(1)
})

test("部門再編後に旧部門の月を締め直すと、未承認の補正を使わず訂正後の実績が出る", async () => {
  const { send, register, confirm, post, close, ledger, journalApproved, read, db, fixture } =
    await setup()
  await register()
  const root = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const unit = crypto.randomUUID()
  const department = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "organization-unit" as const,
    id: unit,
    revision: 1,
    state: "active" as const,
    effectiveFrom: CalendarDateValue.restore("2020-01-01"),
    effectiveTo: null,
    attributes: {
      organizationUnitId: unit,
      code: "SALES",
      officialName: "Sales",
      kind: "DEPARTMENT",
      parentOrganizationUnitId: root.organizationUnitId,
    },
  }
  await fixture.write([department])
  const draft = budget({ scope: { kind: "organization", organization_id: unit } })
  expect((await send(draft)).status).toBe(200)
  expect((await confirm(draft, 1)).status).toBe(200)
  await post({ ...entry("2027-04-10", cash.code, sales.code, 100000), organization_id: unit })
  const period = await close("2027-04")
  const variance = () =>
    read<{ accounts: Json[]; budget: Json }>(budgets + "/" + draft.id + "/variance")
  expect((await variance()).accounts[0]).toMatchObject({ actual_yen: 100000 })
  const next = crypto.randomUUID()
  const date = CalendarDateValue.restore("2027-05-01")
  await fixture.write([
    { ...department, revision: 2, effectiveTo: date },
    {
      ...department,
      id: next,
      effectiveFrom: date,
      attributes: {
        ...department.attributes,
        organizationUnitId: next,
        code: "NEW",
        officialName: "New sales",
      },
    },
  ])
  const change = async (revision: number, action: "reopen" | "close") => {
    const request = {
      ...period,
      status: action === "reopen" ? "closed" : "open",
      expected_revision: revision,
      pending: action,
      change: { type: action + "_requested" },
      reason: "Correct April",
    }
    expect((await ledger("periods", request)).status).toBe(200)
    const result = await ledger("periods", {
      ...request,
      expected_revision: revision + 1,
      status: action === "reopen" ? "open" : "closed",
      pending: null,
      change: {
        type: action === "reopen" ? "reopened" : "closed",
        application_number: await journalApproved("periods", period.id),
      },
    })
    expect(result.status, await result.clone().text()).toBe(200)
  }
  await change(2, "reopen")
  await post({ ...entry("2027-04-25", cash.code, sales.code, 20000), organization_id: unit })
  await change(4, "close")
  const amendment = await send({ ...draft, expected_revision: 2, lines: [], reason: "Amend" })
  expect(amendment.status, await amendment.clone().text()).toBe(200)
  const compared = await variance()
  expect(compared.budget).toMatchObject({ revision: 2 })
  expect(compared.accounts[0]).toMatchObject({
    actual_yen: 120000,
    budget_yen: 2200000,
    months: expect.arrayContaining([
      expect.objectContaining({
        month: "2027-04",
        closed: true,
        budget_yen: 1000000,
        actual_yen: 120000,
      }),
    ]),
  })
})

test("予実は確定した版と締めた月の計上した仕訳だけを比べ、使った版と仕訳の範囲と時点を返す", async () => {
  const { send, register, confirm, post, close, ledger, call, read, db } = await setup()
  await register()
  const draft = budget()
  expect((await send(draft)).status).toBe(200)
  const notConfirmed = await call(`${budgets}/${draft.id}/variance`)
  expect(notConfirmed.status).toBe(409)
  expect(await notConfirmed.text()).toContain("budget_not_confirmed")
  expect((await call(`${budgets}/${crypto.randomUUID()}/variance`)).status).toBe(404)
  expect((await confirm(draft, 1)).status).toBe(200)
  await post(entry("2027-04-10", cash.code, sales.code, 1300000))
  await post(entry("2027-04-20", sales.code, cash.code, 100000))
  await post(entry("2027-04-25", supplies.code, cash.code, 70000))
  await post(entry("2027-05-12", cash.code, sales.code, 900000))
  // 計上していない下書きは実績に数えない。
  expect((await ledger("entries", entry("2027-04-28", cash.code, sales.code, 5000))).status).toBe(
    200,
  )
  await close("2027-04")
  const result = await read<{
    budget: Json
    journal: Json
    accounts: Array<Json & { months: Json[] }>
  }>(`${budgets}/${draft.id}/variance`)
  expect(result.budget).toMatchObject({
    id: draft.id,
    revision: 2,
    application_number: expect.any(Number),
  })
  expect(result.journal).toMatchObject({
    from: "2027-04-01",
    to: "2028-03-31",
    closed_months: ["2027-04"],
    last_posting_number: 4,
    read_at: expect.any(String),
  })
  const [revenue, expense] = result.accounts
  expect(revenue).toMatchObject({
    account_id: sales.id,
    code: "400",
    budget_yen: 2200000,
    closed_budget_yen: 1000000,
    actual_yen: 1200000,
    variance_yen: 200000,
  })
  expect(revenue!.months.slice(0, 2)).toEqual([
    {
      month: "2027-04",
      closed: true,
      budget_yen: 1000000,
      actual_yen: 1200000,
      variance_yen: 200000,
    },
    { month: "2027-05", closed: false, budget_yen: 1200000, actual_yen: null, variance_yen: null },
  ])
  expect(expense).toMatchObject({ code: "500", actual_yen: 70000, variance_yen: 20000 })
  // 補正の下書きは比べず、確定した版を指定すると前の版と比べる。
  expect((await send({ ...draft, expected_revision: 2, title: "Amend", lines: [] })).status).toBe(
    200,
  )
  expect((await read<{ budget: Json }>(`${budgets}/${draft.id}/variance`)).budget).toMatchObject({
    revision: 2,
  })
  expect((await call(`${budgets}/${draft.id}/variance?revision=3`)).status).toBe(409)
  // 予実は読んだ予算と科目の版を監査に残す。
  const audits = await db
    .prepare(
      "SELECT action FROM system_audit_events WHERE action IN ('budget.records.read', 'journal_account.records.read')",
    )
    .all<{ action: string }>()
  expect(new Set(audits.results.map((row) => row.action))).toEqual(
    new Set(["budget.records.read", "journal_account.records.read"]),
  )
  // 仕訳の公開操作は計上した明細だけを科目と月で合計し、読んだ科目を監査に残す。
  const disclosed: string[] = []
  const reading = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: crypto.randomUUID(),
    requestId: crypto.randomUUID(),
    now: new Date(),
    disclose: async (target: string) => {
      disclosed.push(target)
    },
    audit: () => [],
  })
  const totals = await new ReadPostedAccountTotals(reading).execute({
    accountIds: [sales.id, supplies.id, crypto.randomUUID()],
    months: ["2027-04", "2027-05", "2027-06"],
  })
  expect(totals).toMatchObject({
    closed_months: ["2027-04"],
    last_posting_number: 4,
    totals: [
      {
        account_id: expect.any(String),
        month: expect.any(String),
        debit_yen: expect.any(Number),
        credit_yen: expect.any(Number),
      },
      expect.anything(),
      expect.anything(),
    ],
  })
  if (totals instanceof ApplicationError) {
    throw totals
  }
  expect(totals.accounts.map((item) => item.id).sort()).toEqual([sales.id, supplies.id].sort())
  const april = totals.totals.find(
    (item) => item.account_id === sales.id && item.month === "2027-04",
  )
  expect(april).toEqual({
    account_id: sales.id,
    month: "2027-04",
    debit_yen: 100000,
    credit_yen: 1300000,
  })
  const heads = await new ReadJournalAccounts(reading).execute({ accountIds: [sales.id] })
  expect(heads).toMatchObject([
    { id: sales.id, code: "400", normal_side: "credit", status: "active" },
  ])
  expect(disclosed).toEqual(["journal_account", "journal_account"])
})

test("一度も確定していない予算だけを読んだ版で消せ、下書きは理由を省け、確定と補正は理由を要る", async () => {
  const { send, register, confirm, approved, db, call, listed } = await setup()
  await register()
  const remove = (id: string, revision: number) =>
    call(
      `${budgets}/${id}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
  const { reason: _, ...unexplained } = budget()
  expect((await send(unexplained)).status).toBe(200)
  expect((await send({ ...unexplained, expected_revision: 1, title: "Edited" })).status).toBe(200)
  expect((await remove(unexplained.id, 1)).status).toBe(409)
  const removed = await remove(unexplained.id, 2)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: unexplained.id, deleted_revisions: 2 })
  expect((await remove(unexplained.id, 2)).status).toBe(404)
  expect(await countAuditEvents(db, "budget.record.deleted", unexplained.id)).toBe(1)
  // 確定は理由を要り、確定した予算は補正の下書きになっても消せない。
  const draft = budget()
  expect((await send(draft)).status).toBe(200)
  const { reason: __, ...silent } = draft
  const missing = await send({
    ...silent,
    expected_revision: 1,
    change: { type: "confirmed", application_number: await approved(draft.id) },
  })
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("budget_reason_required")
  expect((await confirm(draft, 1)).status).toBe(200)
  const amendment = { ...silent, expected_revision: 2, title: "Amended" }
  const unexplainedAmendment = await send(amendment)
  expect(unexplainedAmendment.status).toBe(409)
  expect(await unexplainedAmendment.text()).toContain("budget_reason_required")
  expect((await send({ ...amendment, reason: "Amend" })).status).toBe(200)
  expect(await listed(draft.id)).toMatchObject({ revision: 3, status: "draft" })
  const retained = await remove(draft.id, 3)
  expect(retained.status).toBe(409)
  expect(await retained.text()).toContain("budget_confirmed_retained")
  await expect(
    db.prepare("DELETE FROM budget_revisions WHERE record_id = ?").bind(draft.id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  expect(await countAuditEvents(db, "budget.record.deleted", draft.id)).toBe(0)
})

test("予算の変更権限が無い人は予算を消せない", async () => {
  const reader = await employedApiFixture("/", "journal,budget", ["budget:read", "journal:read"], 0)
  const response = await reader.call(
    `${budgets}/${crypto.randomUUID()}?expected_revision=1`,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {},
    "DELETE",
  )
  expect(response.status).toBe(403)
})

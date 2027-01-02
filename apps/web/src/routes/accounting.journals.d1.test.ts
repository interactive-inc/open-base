import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { prepareReview } from "@tests/prepare-review"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"

const root = "accounting/journals"
const procedure = "journal_review@1"
const everything = [
  "counterparty:read",
  "counterparty:write",
  "organization:read",
  "tax:read",
  "tax:write",
  "journal:read",
  "journal:write",
  "journal:chart",
  "journal:close",
]

type Json = Record<string, unknown>
type Listed = Json & { id: string; revision: number; approval_payload: Json | null }

const account = (code: string, name: string, category: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  code,
  name,
  category,
  valid_from: "2020-01-01",
  valid_until: null as string | null,
  sub_accounts: [] as Json[],
  status: "active",
  change: { type: "registered" } as Json,
  reason: "Register",
  ...extra,
})
const cash = account("100", "Cash", "asset")
const receivable = account("130", "Accounts receivable", "asset", {
  sub_accounts: [{ code: "A01", name: "Customer A", valid_from: "2020-01-01", valid_until: null }],
})
const taxReceived = account("240", "Consumption tax received", "liability")
const sales = account("400", "Sales", "revenue")
const supplies = account("500", "Supplies", "expense")
const retired = account("590", "Retired expense", "expense", { valid_until: "2027-01-01" })
const chart = [cash, receivable, taxReceived, sales, supplies, retired]

const line = (side: "debit" | "credit", code: string, amount: number, extra: Json = {}) => ({
  side,
  account_code: code,
  sub_account_code: null as string | null,
  amount_minor: amount,
  role: "amount",
  tax: null as Json | null,
  memo: null as string | null,
  ...extra,
})
const entry = (lines: Json[], extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  entry_date: "2027-04-10",
  description: "Sale of services",
  counterparty: null as Json | null,
  lines,
  tax: null as Json | null,
  source: null as Json | null,
  corrects: null as Json | null,
  evidence: [] as Json[],
  status: "draft",
  change: { type: "drafted" } as Json,
  reason: "Record the sale",
  ...extra,
})
const sale = (amount = 1000, extra: Json = {}) =>
  entry([line("debit", "100", amount), line("credit", "400", amount)], extra)

async function setup(features = "counterparty,organization,tax,journal", permissions = everything) {
  const api = await employedApiFixture("/", features, permissions, 0)
  const now = new Date(api.fixture.context.env.NOW ?? Date.now())
  const token = await seedSystemStepUpGrant({ database: api.db }, api.person.accountId, now)
  const review = await prepareReview(api.fixture, api.call, "journal_review")
  type Options = { key?: string; stepUp?: boolean; procedure?: string }
  const send = (resource: string, body: unknown, options: Options = {}) =>
    api.call(
      `${root}/${resource}`,
      body,
      options.key,
      undefined,
      "procedure" in options ? options.procedure : procedure,
      undefined,
      undefined,
      options.stepUp ? { "x-system-step-up": token } : {},
    )
  const read = async <T = Json>(resource: string, query = "") => {
    const response = await api.call(`${root}/${resource}${query}`)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  const listed = async (resource: "entries" | "periods", id: string) => {
    const body = await read<{ data: Listed[] }>(resource, `?id=${id}`)
    return body.data[0]!
  }
  /** 下書きの版を申請し、本人以外の二人が承認する。 */
  const approved = async (resource: "entries" | "periods", id: string) => {
    const current = await listed(resource, id)
    const application = await review.submit(current.approval_payload!)
    await review.approve(application, 1)
    await review.approve(application, 2)
    return application.id
  }
  const register = async () => {
    for (const item of chart) {
      expect((await send("accounts", item)).status).toBe(200)
    }
  }
  /** 下書きを承認に回し、承認を受けた版を計上する。 */
  const post = async (draft: Json, options: Options = {}) => {
    const number = await approved("entries", draft.id as string)
    return send(
      "entries",
      {
        ...draft,
        expected_revision: 1,
        status: "posted",
        change: { type: "posted", application_number: number },
        reason: "Approved",
      },
      options,
    )
  }
  return { ...api, now, send, read, listed, approved, register, post, review }
}

test("勘定科目は機能と権限を確かめ、番号を重複させず、番号と区分を変えず、再送は同じ版を返す", async () => {
  const reader = await employedApiFixture("/", "journal", ["journal:read"], 0)
  expect((await reader.call(`${root}/accounts`, cash)).status).toBe(403)
  expect((await reader.call(`${root}/accounts`, undefined, undefined, "tax")).status).toBe(404)
  const { send, read } = await setup()
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await send("accounts", receivable, { key })).json()).toEqual({
      id: receivable.id,
      revision: 1,
    })
  }
  expect((await send("accounts", { ...receivable, name: "Other" }, { key })).status).toBe(409)
  const duplicate = await send("accounts", { ...cash, code: receivable.code })
  expect(duplicate.status).toBe(409)
  expect(await duplicate.text()).toContain("journal_account_code_taken")
  const update = {
    ...receivable,
    expected_revision: 1,
    change: { type: "updated" },
    reason: "Add a customer",
  }
  for (const invalid of [
    { code: "131" },
    { category: "liability" },
    { sub_accounts: [] },
    { expected_revision: 0 },
  ]) {
    expect((await send("accounts", { ...update, ...invalid })).status).toBe(409)
  }
  expect((await send("accounts", { ...receivable, valid_until: "2019-01-01" })).status).toBe(400)
  const subs = [
    ...receivable.sub_accounts,
    { code: "A02", name: "Customer B", valid_from: "2027-01-01", valid_until: null },
  ]
  expect((await send("accounts", { ...update, sub_accounts: subs })).status).toBe(200)
  const listed = await read<{ data: Json[] }>("accounts", "?search=130")
  expect(listed.data).toMatchObject([{ id: receivable.id, revision: 2, sub_accounts: subs }])
  const history = await read<{ data: Json[] }>("accounts", `?id=${receivable.id}&history=true`)
  expect(history.data.map((row) => row.revision)).toEqual([2, 1])
})

test("貸借の不一致、使えない科目と補助科目、古い版を拒否し、データベースも不一致を拒否する", async () => {
  const { send, register, db, person } = await setup()
  await register()
  const unbalanced = await send(
    "entries",
    entry([line("debit", "100", 1000), line("credit", "400", 999)]),
  )
  expect(unbalanced.status).toBe(400)
  expect(await unbalanced.text()).toContain("journal_entry_unbalanced")
  expect((await send("entries", entry([line("debit", "100", 1000)]))).status).toBe(400)
  for (const lines of [
    [line("debit", "999", 1000), line("credit", "400", 1000)],
    [line("debit", "590", 1000), line("credit", "400", 1000)],
    [line("debit", "130", 1000, { sub_account_code: "Z99" }), line("credit", "400", 1000)],
  ]) {
    const rejected = await send("entries", entry(lines))
    expect(rejected.status).toBe(409)
    expect(await rejected.text()).toContain("journal_account_invalid")
  }
  const draft = sale(1000, {
    lines: [line("debit", "130", 1000, { sub_account_code: "A01" }), line("credit", "400", 1000)],
  })
  expect((await send("entries", draft)).status).toBe(200)
  const revised = { ...draft, expected_revision: 1, change: { type: "revised" }, reason: "Fix" }
  expect((await send("entries", { ...revised, description: "Changed" })).status).toBe(200)
  const stale = await send("entries", { ...revised, description: "Stale" })
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("journal_entry_revision_conflict")
  const changedSource = {
    ...revised,
    expected_revision: 2,
    source: { context: "invoice", record_id: "INV-1", revision: 1 },
  }
  expect((await send("entries", changedSource)).status).toBe(409)
  const insert = (snapshot: Json, revision = 1) =>
    db
      .prepare(
        "INSERT INTO journal_entry_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        snapshot.id,
        revision,
        person.accountId,
        "request",
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  const raw = {
    ...entry([line("debit", "100", 1000), line("credit", "400", 999)]),
    total_minor: 1000,
    approval: null,
  }
  await expect(insert(raw)).rejects.toThrow(/journal_entry_unbalanced/)
  await expect(
    insert({ ...raw, lines: [line("debit", "100", 1000), line("credit", "400", 1000.5)] }),
  ).rejects.toThrow(/journal_entry_unbalanced/)
})

test("預けていない添付を証憑にした下書きは理由を返して保存しない", async () => {
  const { send, read, register } = await setup()
  await register()
  const draft = sale(1000, {
    evidence: [
      {
        attachment_id: crypto.randomUUID(),
        sha256: "a".repeat(64),
        file_name: "receipt.pdf",
        content_type: "application/pdf",
        byte_size: 10,
      },
    ],
  })
  const refused = await send("entries", draft)
  expect(refused.status).toBe(409)
  expect(await refused.text()).toContain("journal_evidence_invalid")
  expect(await read<{ data: Json[] }>("entries", `?id=${draft.id}`)).toMatchObject({ data: [] })
})

test("50件を超える証憑を1回で結び、次の版にさらに足せる", async () => {
  const { send, register, db, person, fixture } = await setup()
  await register()
  const owned = { count: 60, ownerAccountId: person.accountId, at: fixture.at }
  const receipts = await insertPendingAttachments(db, owned)
  const more = await insertPendingAttachments(db, owned)
  const draft = sale(1000, { evidence: receipts })
  expect((await send("entries", draft)).status).toBe(200)
  const revised = {
    ...draft,
    expected_revision: 1,
    evidence: [...receipts, ...more],
    change: { type: "revised" },
    reason: "Add receipts",
  }
  expect((await send("entries", revised)).status).toBe(200)
  expect(
    await db
      .prepare("SELECT count(*) AS linked FROM system_attachments WHERE status = 'linked'")
      .first("linked"),
  ).toBe(120)
})

test("計上は本人以外の承認を受けた下書きの版だけで、同時の計上は一つだけ通り、計上した版は変えない", async () => {
  const { send, register, approved, db, read } = await setup()
  await register()
  const draft = sale(1000)
  expect((await send("entries", draft)).status).toBe(200)
  const posting = (number: number) => ({
    ...draft,
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: number },
    reason: "Approved",
  })
  const number = await approved("entries", draft.id)
  expect((await send("entries", posting(number), { procedure: undefined })).status).toBe(503)
  expect((await send("entries", posting(number), { procedure: "journal_review@2" })).status).toBe(
    409,
  )
  expect((await send("entries", posting(number + 1000))).status).toBe(409)
  expect((await send("entries", { ...posting(number), description: "Other" })).status).toBe(409)
  const results = await Promise.all([
    send("entries", posting(number)),
    send("entries", posting(number)),
  ])
  expect(results.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  const final = await send("entries", {
    ...draft,
    expected_revision: 2,
    change: { type: "revised" },
  })
  expect(final.status).toBe(409)
  const [listed] = (await read<{ data: Json[] }>("entries", `?id=${draft.id}`)).data
  expect(listed).toMatchObject({
    status: "posted",
    revision: 2,
    approval: { application_number: number, entry_revision: 1 },
    approval_payload: null,
    posting: { number: 1, reversed_by: null, replaced_by: [] },
  })
  const other = sale(2000)
  expect((await send("entries", other)).status).toBe(200)
  const pending = await send("entries", {
    ...other,
    expected_revision: 1,
    status: "discarded",
    change: { type: "discarded" },
    reason: "Mistake",
  })
  expect(pending.status).toBe(200)
  const discarded = await send("entries", {
    ...other,
    expected_revision: 2,
    status: "posted",
    change: { type: "posted", application_number: number },
  })
  expect(discarded.status).toBe(409)
  expect(await discarded.text()).toContain("journal_entry_final")
  await expect(
    db.prepare("UPDATE journal_entry_revisions SET snapshot_json = snapshot_json").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(db.prepare("DELETE FROM journal_lines").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await expect(db.prepare("DELETE FROM journal_postings").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  await expect(
    db
      .prepare(
        "INSERT INTO journal_lines (entry_id, line_no, entry_date, side, journal_account_code, amount_minor) VALUES (?, 3, '2027-04-10', 'debit', '100', 1)",
      )
      .bind(draft.id)
      .run(),
  ).rejects.toThrow(/journal_line_derived/)
  const voided = await send("accounts", {
    ...cash,
    expected_revision: 1,
    status: "voided",
    change: { type: "voided" },
    reason: "Mistake",
  })
  expect(voided.status).toBe(409)
  const balance = await read<Json>("trial-balances", "?from=2027-04-01&to=2027-04-30")
  expect(balance).toMatchObject({
    debit_minor: 1000,
    credit_minor: 1000,
    balanced: true,
    accounts: [
      { code: "100", opening_minor: 0, debit_minor: 1000, credit_minor: 0, closing_minor: 1000 },
      { code: "400", normal_side: "credit", credit_minor: 1000, closing_minor: 1000 },
    ],
  })
})

test("締めは承認と再認証で確定し、二重に締めず、締めた期間に計上させず、年度は月を締めてから締める", async () => {
  const { send, register, post, approved, listed, db, person } = await setup()
  await register()
  const april = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    period: { type: "month", month: "2027-04" },
    status: "open",
    pending: "close",
    change: { type: "close_requested" } as Json,
    reason: "Close April",
  }
  expect((await send("periods", april)).status).toBe(200)
  expect(await listed("periods", april.id)).toMatchObject({
    period_key: "month:2027-04",
    starts_on: "2027-04-01",
    ends_on: "2027-04-30",
    approval_payload: { journal_action: "close", journal_record_id: april.id },
  })
  const taken = await send("periods", { ...april, id: crypto.randomUUID() })
  expect(taken.status).toBe(409)
  expect(await taken.text()).toContain("journal_period_taken")
  expect((await send("periods", { ...april, expected_revision: 1 })).status).toBe(409)
  const number = await approved("periods", april.id)
  const close = {
    ...april,
    expected_revision: 1,
    status: "closed",
    pending: null,
    change: { type: "closed", application_number: number },
    reason: "Approved",
  }
  const missing = await send("periods", close)
  expect(missing.status).toBe(403)
  expect(await missing.text()).toContain("step_up_required")
  const results = await Promise.all([
    send("periods", close, { stepUp: true }),
    send("periods", close, { stepUp: true }),
  ])
  expect(results.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  const twice = await send("periods", { ...close, expected_revision: 2 }, { stepUp: true })
  expect(twice.status).toBe(409)
  const draft = sale(1000, { entry_date: "2027-04-15" })
  expect((await send("entries", draft)).status).toBe(200)
  const closed = await post(draft)
  expect(closed.status).toBe(409)
  expect(await closed.text()).toContain("journal_period_closed")
  const raw = {
    ...draft,
    id: crypto.randomUUID(),
    total_minor: 1000,
    approval: null,
    prepared_by: person.accountId,
  }
  const insert = (snapshot: Json, revision: number) =>
    db
      .prepare(
        "INSERT INTO journal_entry_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        raw.id,
        revision,
        person.accountId,
        "request",
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  await insert(raw, 1)
  await expect(
    insert(
      {
        ...raw,
        expected_revision: 1,
        status: "posted",
        change: { type: "posted", application_number: 1 },
        approval: { application_number: 1, entry_revision: 1 },
      },
      2,
    ),
  ).rejects.toThrow(/journal_period_closed/)
  const year = {
    ...april,
    id: crypto.randomUUID(),
    period: { type: "year", starts_on: "2027-04-01", ends_on: "2028-03-31" },
  }
  const months = await send("periods", year)
  expect(months.status).toBe(409)
  expect(await months.text()).toContain("journal_period_months_open")
  expect(
    (
      await send("periods", {
        ...year,
        period: { type: "year", starts_on: "2027-04-02", ends_on: "2028-03-31" },
      })
    ).status,
  ).toBe(400)
  const reopen = {
    ...close,
    expected_revision: 2,
    pending: "reopen",
    change: { type: "reopen_requested" },
    reason: "Late invoice",
  }
  expect((await send("periods", reopen)).status).toBe(200)
  const reopened = {
    ...reopen,
    expected_revision: 3,
    status: "open",
    pending: null,
    change: { type: "reopened", application_number: await approved("periods", april.id) },
  }
  expect((await send("periods", reopened)).status).toBe(403)
  expect((await send("periods", reopened, { stepUp: true })).status).toBe(200)
  expect(await listed("periods", april.id)).toMatchObject({
    status: "open",
    approval: { action: "reopen", period_revision: 3 },
    approval_payload: null,
  })
  const late = await send("entries", {
    ...draft,
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: await approved("entries", draft.id) },
  })
  expect(late.status).toBe(200)

  const may = { ...april, id: crypto.randomUUID(), period: { type: "month", month: "2027-05" } }
  expect((await send("periods", may)).status).toBe(200)
  const confirm = async (request: Json, revision: number) =>
    send(
      "periods",
      {
        ...request,
        expected_revision: revision,
        status: "closed",
        pending: null,
        change: {
          type: "closed",
          application_number: await approved("periods", request.id as string),
        },
      },
      { stepUp: true },
    )
  expect((await confirm(may, 1)).status).toBe(200)
  const fiscal = {
    ...april,
    id: crypto.randomUUID(),
    period: { type: "year", starts_on: "2027-05-01", ends_on: "2027-05-31" },
  }
  expect((await send("periods", fiscal)).status).toBe(200)
  expect((await confirm(fiscal, 1)).status).toBe(200)
  const locked = await send("periods", {
    ...may,
    expected_revision: 2,
    status: "closed",
    pending: "reopen",
    change: { type: "reopen_requested" },
  })
  expect(locked.status).toBe(409)
  expect(await locked.text()).toContain("journal_period_year_closed")
})

test("消費税は公開操作で計算して仕訳に固定し、消費税の行と照合する", async () => {
  const { send, register, read, call } = await setup()
  await register()
  const profile = {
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
  expect((await call("accounting/taxes/profiles", profile)).status).toBe(200)
  const taxed = (amount: number) => ({
    tax: {
      category: "standard",
      taxed_on: "2027-04-10",
      date_basis: "delivery",
      transitional: null,
    },
    amount_minor: amount,
  })
  const exclusive = entry(
    [
      line("debit", "130", 1105, { sub_account_code: "A01" }),
      line("credit", "400", 1005, taxed(1005)),
      line("credit", "240", 100, { role: "tax" }),
    ],
    { tax: { price_basis: "exclusive", rounding: null } },
  )
  expect((await send("entries", exclusive)).status).toBe(200)
  const [saved] = (await read<{ data: Json[] }>("entries", `?id=${exclusive.id}`)).data
  expect(saved).toMatchObject({
    tax_result: {
      price_basis: "exclusive",
      rounding: "floor",
      rounding_source: "profile",
      profile: { id: profile.id, revision: 1 },
      debit: null,
      credit: {
        consideration_minor: 1005,
        tax_minor: 100,
        rule_versions: ["2027-04-01"],
        lines: [{ index: 1, category: "standard", rule_version: "2027-04-01" }],
      },
    },
  })
  const mismatch = await send(
    "entries",
    entry(
      [
        line("debit", "130", 1106),
        line("credit", "400", 1005, taxed(1005)),
        line("credit", "240", 101, { role: "tax" }),
      ],
      { tax: { price_basis: "exclusive", rounding: null } },
    ),
  )
  expect(mismatch.status).toBe(409)
  expect(await mismatch.text()).toContain("journal_tax_mismatch")
  const ceiling = entry(
    [
      line("debit", "100", 1106),
      line("credit", "400", 1005, taxed(1005)),
      line("credit", "240", 101, { role: "tax" }),
    ],
    { tax: { price_basis: "exclusive", rounding: "ceil" } },
  )
  expect((await send("entries", ceiling)).status).toBe(200)
  const inclusive = entry([line("debit", "100", 1100), line("credit", "400", 1100, taxed(1100))], {
    tax: { price_basis: "inclusive", rounding: "floor" },
  })
  expect((await send("entries", inclusive)).status).toBe(200)
  const [included] = (await read<{ data: Json[] }>("entries", `?id=${inclusive.id}`)).data
  expect(included).toMatchObject({
    tax_result: {
      rounding_source: "entry",
      profile: null,
      credit: { tax_minor: 100, total_minor: 1100 },
    },
  })
  const unknown = entry(
    [
      line("debit", "100", 1100),
      line("credit", "400", 1100, { tax: { ...taxed(0).tax, category: "unknown_rate" } }),
    ],
    { tax: { price_basis: "inclusive", rounding: "floor" } },
  )
  expect((await send("entries", unknown)).status).toBe(409)
  const disabled = await call(
    `${root}/entries`,
    { ...inclusive, id: crypto.randomUUID() },
    undefined,
    "counterparty,organization,journal",
  )
  expect(disabled.status).toBe(403)
  expect(await disabled.text()).toContain("tax_reference_forbidden")
  const changed = await call("accounting/taxes/profiles", {
    ...profile,
    expected_revision: 1,
    invoice_rounding: "ceil",
    change: { type: "updated" },
    reason: "Change rounding",
  })
  expect(changed.status).toBe(200)
  const recalculated = {
    ...exclusive,
    expected_revision: 1,
    change: { type: "revised" },
    reason: "Recalculate",
  }
  const outdated = await send("entries", recalculated)
  expect(outdated.status).toBe(409)
  expect(await outdated.text()).toContain("journal_tax_mismatch")
  const rounded = {
    ...recalculated,
    lines: [
      line("debit", "130", 1106, { sub_account_code: "A01" }),
      line("credit", "400", 1005, taxed(1005)),
      line("credit", "240", 101, { role: "tax" }),
    ],
  }
  expect((await send("entries", rounded)).status).toBe(200)
  const [current] = (await read<{ data: Json[] }>("entries", `?id=${exclusive.id}`)).data
  expect(current).toMatchObject({
    revision: 2,
    tax_result: { rounding: "ceil", profile: { id: profile.id, revision: 2 } },
  })
})

test("税率ごとの期間計は計上分だけ、取消は元の税額を取消日に一度だけ差し引く", async () => {
  const { send, post, register, read, call } = await setup()
  await register()
  const lines = [
    line("debit", "100", 1105),
    line("credit", "400", 1005, {
      tax: {
        category: "standard",
        taxed_on: "2027-04-10",
        date_basis: "delivery",
        transitional: null,
      },
    }),
    line("credit", "240", 100, { role: "tax" }),
  ]
  const tax = { price_basis: "exclusive", rounding: "floor" }
  const original = entry(lines, { tax })
  const period = "?from=2027-04-01&to=2027-04-30&tax_groups=1"
  expect((await send("entries", original)).status).toBe(200)
  expect(await read("trial-balances", period)).toMatchObject({ tax_groups: [] })
  expect((await post(original)).status).toBe(200)
  expect(await read("trial-balances", period)).toMatchObject({
    tax_groups: [
      {
        kind: "taxable",
        side: "credit",
        reduced: false,
        rate_percent: 10,
        consideration_minor: 1005,
        tax_minor: 100,
        total_minor: 1105,
      },
    ],
  })
  const unit = crypto.randomUUID()
  expect(await read("trial-balances", period + "&organization_id=" + unit)).toMatchObject({
    organization_id: unit,
    accounts: [],
    tax_groups: [],
  })
  expect(
    (await call(`${root}/trial-balances${period}&organization_id=${unit}&transfer_to=300`)).status,
  ).toBe(400)
  const reversal = entry(
    lines.map((row) => ({ ...row, side: row.side === "debit" ? "credit" : "debit" })),
    {
      entry_date: "2027-05-10",
      tax,
      corrects: { entry_id: original.id, kind: "reversal" },
    },
  )
  expect((await send("entries", reversal)).status).toBe(200)
  expect((await post(reversal, { stepUp: true })).status).toBe(200)
  expect(await read("trial-balances", "?from=2027-05-01&to=2027-05-31&tax_groups=1")).toMatchObject(
    { tax_groups: [{ side: "credit", tax_minor: -100, total_minor: -1105 }] },
  )
  expect(await read("trial-balances", "?from=2027-04-01&to=2027-05-31&tax_groups=1")).toMatchObject(
    { tax_groups: [{ side: "credit", tax_minor: 0, total_minor: 0 }] },
  )
})

test("計上した仕訳は反対仕訳で一度だけ取り消し、新しい仕訳は取消の後に計上し、元の仕訳に結ぶ", async () => {
  const { db, send, register, post, read } = await setup()
  await register()
  const original = sale(1000)
  expect((await send("entries", original)).status).toBe(200)
  expect((await post(original)).status).toBe(200)
  const replacement = sale(1200, {
    corrects: { entry_id: original.id, kind: "replacement" },
    description: "Corrected sale",
  })
  expect((await send("entries", replacement)).status).toBe(200)
  const early = await post(replacement)
  expect(early.status).toBe(409)
  expect(await early.text()).toContain("journal_replacement_unreversed")
  const mirrored = [line("credit", "100", 1000), line("debit", "400", 1000)]
  const crooked = entry([line("credit", "100", 900), line("debit", "400", 900)], {
    corrects: { entry_id: original.id, kind: "reversal" },
  })
  expect((await send("entries", crooked)).status).toBe(409)
  const reversal = entry(mirrored, {
    corrects: { entry_id: original.id, kind: "reversal" },
    description: "Reverse the sale",
    entry_date: "2027-05-01",
  })
  const drafted = await send("entries", reversal)
  expect(await drafted.text()).toBe('{"id":"' + reversal.id + '","revision":1}')
  const unauthenticated = await post(reversal)
  expect(unauthenticated.status).toBe(403)
  expect(await unauthenticated.text()).toContain("step_up_required")
  expect((await post(reversal, { stepUp: true })).status).toBe(200)
  const again = entry(mirrored, { corrects: { entry_id: original.id, kind: "reversal" } })
  expect((await send("entries", again)).status).toBe(409)
  const ofReversal = entry([line("debit", "100", 1000), line("credit", "400", 1000)], {
    corrects: { entry_id: reversal.id, kind: "reversal" },
  })
  expect((await send("entries", ofReversal)).status).toBe(409)
  expect((await post(replacement)).status).toBe(200)
  const [corrected] = (await read<{ data: Json[] }>("entries", `?id=${original.id}`)).data
  expect(corrected).toMatchObject({
    status: "posted",
    posting: { number: 1, reversed_by: reversal.id, replaced_by: [replacement.id] },
  })
  const balance = await read<Json>("trial-balances", "?from=2027-04-01&to=2027-05-31")
  expect(balance).toMatchObject({
    balanced: true,
    accounts: [
      { code: "100", debit_minor: 2200, credit_minor: 1000, closing_minor: 1200 },
      { code: "400", debit_minor: 1000, credit_minor: 2200, closing_minor: 1200 },
    ],
  })
  const april = await read<Json>("trial-balances", "?from=2027-05-01&to=2027-05-31")
  expect(april).toMatchObject({
    accounts: [
      { code: "100", opening_minor: 2200, credit_minor: 1000, closing_minor: 1200 },
      { code: "400", opening_minor: 2200, debit_minor: 1000, closing_minor: 1200 },
    ],
  })
  // 計上は高、取消の計上は重大として、共通の入口が再認証と業務の承認の照合を記録する。
  const controls = await db
    .prepare(
      `SELECT phase, level, step_up, approval, status, reason_code FROM system_operation_controls
       WHERE operation = 'POST /accounting/journals/entries' AND phase <> 'authorized'
       ORDER BY rowid`,
    )
    .all()
  expect(controls.results).toEqual([
    {
      phase: "completed",
      level: "high",
      step_up: "not_required",
      approval: "verified",
      status: 200,
      reason_code: null,
    },
    {
      phase: "failed",
      level: "high",
      step_up: "not_required",
      approval: "not_verified",
      status: 409,
      reason_code: null,
    },
    {
      phase: "denied",
      level: "critical",
      step_up: "missing",
      approval: "not_required",
      status: null,
      reason_code: "step_up_required",
    },
    {
      phase: "completed",
      level: "critical",
      step_up: "verified",
      approval: "verified",
      status: 200,
      reason_code: null,
    },
    {
      phase: "completed",
      level: "high",
      step_up: "not_required",
      approval: "verified",
      status: 200,
      reason_code: null,
    },
  ])
})

test("100を超える明細の仕訳を一つの束縛で保存して計上し、元帳でページを分けて残高を辿れる", async () => {
  const { send, register, post, read } = await setup()
  await register()
  const lines = [
    ...Array.from({ length: 149 }, (_, index) =>
      line("debit", "500", 10, { memo: `Item ${index + 1}` }),
    ),
    line("credit", "100", 1490),
  ]
  const large = entry(lines, { description: "Many supplies" })
  expect((await send("entries", large)).status).toBe(200)
  expect((await post(large)).status).toBe(200)
  const first = await read<Json & { rows: Json[] }>(
    "ledgers",
    "?account_code=500&from=2027-04-01&to=2027-04-30&limit=100",
  )
  expect(first).toMatchObject({
    account: { code: "500", normal_side: "debit" },
    opening_minor: 0,
    debit_minor: 1490,
    credit_minor: 0,
    closing_minor: 1490,
    next_offset: 100,
  })
  expect(first.rows).toHaveLength(100)
  expect(first.rows[0]).toMatchObject({
    entry_id: large.id,
    entry_number: 1,
    line_no: 1,
    memo: "Item 1",
    counter_account_codes: ["100"],
    debit_minor: 10,
    credit_minor: null,
    balance_minor: 10,
  })
  const second = await read<Json & { rows: Json[] }>(
    "ledgers",
    "?account_code=500&from=2027-04-01&to=2027-04-30&limit=100&offset=100",
  )
  expect(second.rows).toHaveLength(49)
  expect(second.rows.at(-1)).toMatchObject({ line_no: 149, balance_minor: 1490 })
  expect(second.next_offset).toBeNull()
  const cashBook = await read<Json & { rows: Json[] }>(
    "ledgers",
    "?account_code=100&from=2027-04-11&to=2027-04-30",
  )
  expect(cashBook).toMatchObject({ opening_minor: -1490, closing_minor: -1490, rows: [] })
  expect(
    (await send("entries", entry(Array.from({ length: 1001 }, () => line("debit", "500", 1)))))
      .status,
  ).toBe(400)
  expect((await read<Json>("trial-balances", "?from=2027-04-01&to=2027-04-30")).balanced).toBe(true)
})

test("仕訳は日付、金額、取引先を範囲で組み合わせて検索し、取引先の版と元の記録の重複を確かめる", async () => {
  const { subjectOf, send, register, read, call } = await setup()
  await register()
  const party = {
    id: crypto.randomUUID(),
    name: "Example Customer",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    expected_revision: 0,
    reason: "Register",
  }
  expect((await call("external/counterparties", await subjectOf(party))).status).toBe(200)
  const counterparty = { id: party.id, revision: 1, name: party.name }
  const early = sale(1000, { counterparty, entry_date: "2027-06-01" })
  const large = sale(5000, { counterparty, entry_date: "2027-06-15" })
  const anonymous = sale(5000, { entry_date: "2027-06-20" })
  for (const item of [early, large, anonymous]) {
    expect((await send("entries", item)).status).toBe(200)
  }
  const stale = await send(
    "entries",
    sale(1000, { counterparty: { ...counterparty, revision: 2 } }),
  )
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("journal_counterparty_outdated")
  const found = await read<{ data: Json[] }>(
    "entries",
    `?from=2027-06-10&to=2027-06-30&min_amount=4000&counterparty_id=${party.id}`,
  )
  expect(found.data.map((row) => row.id)).toEqual([large.id])
  const range = await read<{ data: Json[] }>(
    "entries",
    "?from=2027-06-01&to=2027-06-30&max_amount=4999",
  )
  expect(range.data.map((row) => row.id)).toEqual([early.id])
  const all = await read<{ data: Json[] }>("entries", "?from=2027-06-01&to=2027-06-30&status=draft")
  expect(new Set(all.data.map((row) => row.id))).toEqual(
    new Set([early.id, large.id, anonymous.id]),
  )
  expect((await call(`${root}/entries?from=2027-06-30&to=2027-06-01`)).status).toBe(400)
  const source = { context: "invoice", record_id: "INV-0001", revision: 1 }
  expect((await send("entries", sale(1000, { source }))).status).toBe(200)
  const duplicate = await send("entries", sale(1000, { source }))
  expect(duplicate.status).toBe(409)
  expect(await duplicate.text()).toContain("journal_source_taken")
  const bySource = await read<{ data: Json[] }>("entries", "?search=INV-0001")
  expect(bySource.data).toMatchObject([{ source }])
})

test("他のcontextは公開操作で仕訳の下書きを自分のバッチに並べ、再送は文を返さず、計上はしない", async () => {
  const { send, register, db, person, read } = await setup()
  await register()
  const audits: string[] = []
  const context = {
    db,
    guards: [],
    accountId: person.accountId,
    requestId: crypto.randomUUID(),
    now: new Date(),
    disclose: async () => {},
    audit: (change: { targetType: string }) => {
      audits.push(change.targetType)
      return []
    },
  }
  const drafts = new JournalDrafts(withRevisionAccess(createContext(context.db), context))
  const draft = sale(3000, { source: { context: "expense", record_id: "EXP-1", revision: 2 } })
  const key = crypto.randomUUID()
  const prepared = await drafts.prepare(draft, key)
  if (prepared instanceof ApplicationError) {
    throw prepared
  }
  expect(prepared).toMatchObject({ id: draft.id, revision: 1 })
  await db.batch([...prepared.statements])
  expect(audits).toEqual(["journal_entry"])
  expect(await drafts.prepare(draft, key)).toEqual({ id: draft.id, revision: 1, statements: [] })
  expect(await drafts.prepare({ ...draft, source: null }, crypto.randomUUID())).toMatchObject({
    constructor: ConflictError,
    code: "journal_draft_invalid",
  })
  expect(
    await drafts.prepare(
      {
        ...draft,
        id: crypto.randomUUID(),
        status: "posted",
        change: { type: "posted", application_number: 1 },
      },
      crypto.randomUUID(),
    ),
  ).toMatchObject({ constructor: ConflictError, code: "journal_draft_invalid" })
  const taken = await drafts.prepare(sale(3000, { source: draft.source }), crypto.randomUUID())
  if (taken instanceof ApplicationError) {
    throw taken
  }
  await expect(db.batch([...taken.statements])).rejects.toThrow("journal_source_taken")
  const [saved] = (await read<{ data: Json[] }>("entries", `?id=${draft.id}`)).data
  expect(saved).toMatchObject({
    status: "draft",
    source: draft.source,
    prepared_by: person.accountId,
  })
  expect(
    (await send("entries", { ...draft, expected_revision: 1, change: { type: "revised" } })).status,
  ).toBe(200)
})

test("台帳の権限のない承認者が計上する仕訳の申請から貸借、科目、金額、摘要だけを読める", async () => {
  const { send, register, listed, call, fixture, review, db, person } = await setup()
  await register()
  const first = fixture.people[1]!
  const outsider = fixture.people[3]!
  await grantPermissions(db, outsider.accountId, ["application:read:all"])
  const evidence = await insertPendingAttachments(db, {
    count: 1,
    ownerAccountId: person.accountId,
    at: fixture.at,
  })
  const draft = entry(
    [line("debit", "100", 1000, { memo: "Cash sale" }), line("credit", "400", 1000)],
    { evidence },
  )
  expect((await send("entries", draft)).status).toBe(200)
  const saved = await listed("entries", draft.id)
  const application = await review.submit(saved.approval_payload!)
  const open = (who = first, id = draft.id) =>
    call(
      `${root}/entries/${id}/revisions/1/approval-lines?application_number=${application.id}`,
      undefined,
      undefined,
      undefined,
      procedure,
      who,
    )
  expect(
    (await call(root + "/entries", undefined, undefined, undefined, procedure, first)).status,
  ).toBe(403)
  const attachment = await call(
    `${root}/entries/${draft.id}/revisions/1/evidence/${evidence[0]!.attachment_id}?application_number=${application.id}`,
    undefined,
    undefined,
    undefined,
    procedure,
    first,
  )
  expect(attachment.status).toBe(403)
  expect((await open(outsider)).status).toBe(404)
  // 委任を受けている間だけ、その人も同じ明細を見られる。
  await db
    .prepare(
      "INSERT INTO system_delegations(id,delegator_account_id,delegate_account_id,starts_at,ends_at,created_at) VALUES(?1,?2,?3,?4,?5,?4)",
    )
    .bind(
      crypto.randomUUID(),
      first.accountId,
      outsider.accountId,
      fixture.at.getTime(),
      fixture.at.getTime() + 60_000,
    )
    .run()
  expect((await open(outsider)).status).toBe(200)
  await db.prepare("UPDATE system_delegations SET revoked_at=?").bind(fixture.at.getTime()).run()
  expect((await open(outsider)).status).toBe(404)
  const other = sale()
  expect((await send("entries", other)).status).toBe(200)
  expect((await open(first, other.id)).status).toBe(404)
  const response = await open()
  expect(response.status, await response.clone().text()).toBe(200)
  expect(await response.json()).toEqual({
    id: draft.id,
    revision: 1,
    application_number: application.id,
    lines: [
      {
        side: "debit",
        account_code: "100",
        sub_account_code: null,
        amount_minor: 1000,
        memo: "Cash sale",
      },
      {
        side: "credit",
        account_code: "400",
        sub_account_code: null,
        amount_minor: 1000,
        memo: null,
      },
    ],
  })
  await review.approve(application, 1)
  await review.approve(application, 2)
  const posted = await send("entries", {
    ...draft,
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: application.id },
    reason: "Approved",
  })
  expect(posted.status).toBe(200)
  const audit = await db
    .prepare(
      "SELECT actor_account_id,target_id,metadata_json FROM system_audit_events WHERE action='journal_entry.approval_lines.read' AND actor_account_id=?",
    )
    .bind(first.accountId)
    .first<{ actor_account_id: string; target_id: string; metadata_json: string }>()
  expect(audit).toMatchObject({ actor_account_id: first.accountId, target_id: draft.id })
  expect(JSON.parse(audit!.metadata_json)).toMatchObject({
    applicationNumber: application.id,
    revision: 1,
  })
})

test("一年分の売上を月ごとに計上し、全月の締めと年度の締めを経て翌期の残高につなぐ", async () => {
  const { register, send, approved, post, read, listed } = await setup()
  await register()
  const closePeriod = async (period: Json) => {
    const request = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      period,
      status: "open",
      pending: "close",
      change: { type: "close_requested" },
      reason: "Close period",
    }
    expect((await send("periods", request)).status).toBe(200)
    const decision = {
      ...request,
      expected_revision: 1,
      status: "closed",
      pending: null,
      change: { type: "closed", application_number: await approved("periods", request.id) },
    }
    const key = crypto.randomUUID()
    const close = () => send("periods", decision, { stepUp: true, key })
    expect((await close()).status).toBe(200)
    expect((await close()).status).toBe(200)
    expect(await listed("periods", request.id)).toMatchObject({ revision: 2, status: "closed" })
  }
  const fiscal = { type: "year", starts_on: "2027-04-01", ends_on: "2028-03-31" }
  for (let index = 0; index < 12; index++) {
    const date = new Date(Date.UTC(2027, 4 + index, 0)).toISOString().slice(0, 10)
    const draft = sale(1000 + index, { entry_date: date })
    expect((await send("entries", draft)).status).toBe(200)
    expect((await post(draft)).status).toBe(200)
    await closePeriod({ type: "month", month: date.slice(0, 7) })
  }
  await closePeriod(fiscal)
  const balance = await read("trial-balances", "?from=2027-04-01&to=2028-03-31")
  expect(balance).toMatchObject({
    debit_minor: 12066,
    credit_minor: 12066,
    balanced: true,
    accounts: [
      { code: "100", opening_minor: 0, closing_minor: 12066 },
      { code: "400", opening_minor: 0, closing_minor: 12066 },
    ],
  })
  const next = sale(500, { entry_date: "2028-04-01" })
  expect((await send("entries", next)).status).toBe(200)
  expect((await post(next)).status).toBe(200)
  expect(await read("trial-balances", "?from=2028-04-01&to=2028-04-30")).toMatchObject({
    accounts: expect.arrayContaining([
      expect.objectContaining({ code: "100", opening_minor: 12066, closing_minor: 12566 }),
    ]),
  })
})

test("損益振替は期間の最新の仕訳だけを承認して計上し、振替後も当期の損益を保持する", async () => {
  const { register, send, read, post } = await setup()
  await register()
  expect((await send("accounts", account("300", "Retained earnings", "equity"))).status).toBe(200)
  const range = "?from=2027-04-01&to=2028-03-31"
  const proposal = async () => {
    const result = await read<{ statements: { transfer: Json } }>(
      "trial-balances",
      range + "&transfer_to=300",
    )
    return { ...result.statements.transfer, id: crypto.randomUUID() }
  }
  const salesDraft = sale(1000)
  expect((await send("entries", salesDraft)).status).toBe(200)
  expect((await post(salesDraft)).status).toBe(200)
  const obsolete = await proposal()
  expect((await send("entries", obsolete)).status).toBe(200)
  const expense = entry([line("debit", "500", 400), line("credit", "100", 400)])
  expect((await send("entries", expense)).status).toBe(200)
  expect((await post(expense)).status).toBe(200)
  expect((await post(obsolete)).status).toBe(409)
  const transfer = await proposal()
  expect(transfer).toMatchObject({
    entry_date: "2028-03-31",
    lines: [
      { account_code: "400", side: "debit", amount_minor: 1000 },
      { account_code: "500", side: "credit", amount_minor: 400 },
      { account_code: "300", side: "credit", amount_minor: 600 },
    ],
  })
  expect(
    (
      await send("entries", {
        ...transfer,
        lines: [line("debit", "400", 1000), line("credit", "300", 1000)],
      })
    ).status,
  ).toBe(409)
  expect((await send("entries", transfer)).status).toBe(200)
  expect((await post(transfer)).status).toBe(200)
  expect(await read("trial-balances", range + "&transfer_to=300")).toMatchObject({
    balanced: true,
    statements: {
      balance_sheet: {
        assets_minor: 600,
        liabilities_minor: 0,
        equity_minor: 600,
        untransferred_profit_minor: 0,
        balanced: true,
      },
      profit_and_loss: { revenue_minor: 1000, expenses_minor: 400, profit_minor: 600 },
      transfer: null,
    },
  })
  expect(await read("trial-balances", "?from=2028-04-01&to=2028-04-30&statements=1")).toMatchObject(
    { statements: { balance_sheet: { equity_minor: 600 }, profit_and_loss: { profit_minor: 0 } } },
  )
})

test("期中に使えた費用科目が期末に失効しているときは、損益を集計し振替案だけを断る", async () => {
  const { register, send, read, call, post } = await setup()
  await register()
  expect((await send("accounts", account("300", "Retained earnings", "equity"))).status).toBe(200)
  expect(
    (
      await send(
        "accounts",
        account("510", "Earlier expense", "expense", { valid_until: "2027-07-01" }),
      )
    ).status,
  ).toBe(200)
  const expense = entry([line("debit", "510", 200), line("credit", "100", 200)])
  expect((await send("entries", expense)).status).toBe(200)
  expect((await post(expense)).status).toBe(200)
  const year = "?from=2027-01-01&to=2027-12-31"
  expect(await read("trial-balances", year + "&statements=1")).toMatchObject({
    statements: { profit_and_loss: { profit_minor: -200 }, transfer: null },
  })
  expect(
    await read("trial-balances", "?from=2027-01-01&to=2027-06-30&transfer_to=300"),
  ).toMatchObject({
    statements: {
      transfer: {
        lines: [
          { account_code: "510", amount_minor: 200 },
          { account_code: "300", amount_minor: 200 },
        ],
      },
    },
  })
  const response = await call(`${root}/trial-balances${year}&transfer_to=300`)
  expect(response.status).toBe(409)
  expect(await response.text()).toContain("journal_transfer_source_invalid (510, 2027-12-31)")
  const offset = entry([line("debit", "100", 200), line("credit", "510", 200)])
  expect((await send("entries", offset)).status).toBe(200)
  expect((await post(offset)).status).toBe(200)
  expect(await read("trial-balances", year + "&transfer_to=300")).toMatchObject({
    statements: { transfer: null },
  })
})

test("行の案件と部門を確かめ、部門ごとにも貸借を一致させ、部門の試算表は行の部門で数える", async () => {
  const { send, post, register, read, call, db, fixture } = await setup(
    "counterparty,organization,tax,journal,project",
    [...everything, "project:read"],
  )
  await register()
  const { organizationUnitId: unit } = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const refused = async (lines: Json[], code: string) => {
    const response = await send("entries", entry(lines))
    expect(response.status).toBe(409)
    expect(await response.text()).toContain(code)
  }
  await refused(
    [line("debit", "500", 300, { project_id: crypto.randomUUID() }), line("credit", "100", 300)],
    "journal_project_unavailable",
  )
  await refused(
    [
      line("debit", "500", 300, { organization_id: crypto.randomUUID() }),
      line("credit", "100", 300),
    ].map((row) => ({ ...row, organization_id: "0b9e3c51-2f4a-4c8e-9d1b-6a7f8e9d0c12" })),
    "journal_organization",
  )
  const unbalanced = [
    line("debit", "500", 300, { organization_id: unit }),
    line("credit", "100", 300),
  ]
  expect((await send("entries", entry(unbalanced))).status).toBe(400)
  const split = entry([
    line("debit", "500", 300, { organization_id: unit }),
    line("debit", "500", 700),
    line("credit", "100", 300, { organization_id: unit }),
    line("credit", "100", 700),
  ])
  expect((await send("entries", split)).status).toBe(200)
  expect((await post(split)).status).toBe(200)
  const period = `?from=2027-04-01&to=2027-04-30&organization_id=${unit}`
  expect(await read("trial-balances", period)).toMatchObject({
    accounts: expect.arrayContaining([
      expect.objectContaining({ code: "500", debit_minor: 300 }),
      expect.objectContaining({ code: "100", credit_minor: 300 }),
    ]),
  })
  // 税額は仕訳と税率ごとに一度だけ端数処理するので、部門の混ざる仕訳があれば部門の税率別の集計を断る。
  const tax = {
    category: "standard",
    taxed_on: "2027-04-10",
    date_basis: "delivery",
    transitional: null,
  }
  const taxed = entry(
    [
      line("debit", "500", 1100, { organization_id: unit, tax }),
      line("debit", "500", 2200, { tax }),
      line("credit", "100", 1100, { organization_id: unit }),
      line("credit", "100", 2200),
    ],
    { tax: { price_basis: "inclusive", rounding: "floor" } },
  )
  expect((await send("entries", taxed)).status).toBe(200)
  expect((await post(taxed)).status).toBe(200)
  const shared = await call(`${root}/trial-balances${period}&tax_groups=1`)
  expect(shared.status).toBe(409)
  expect(await shared.text()).toContain("journal_tax_groups_shared")
  expect(await read("trial-balances", "?from=2027-04-01&to=2027-04-30&tax_groups=1")).toMatchObject(
    { tax_groups: [{ side: "debit", tax_minor: 300, total_minor: 3300 }] },
  )
})

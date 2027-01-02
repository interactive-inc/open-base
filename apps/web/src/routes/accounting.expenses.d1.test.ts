import { withOrganizationSubject } from "@tests/external-subject"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { RecordExpense } from "@open-base/core/expense/expense/application/record-expense"
import { concurrentRetry } from "@tests/accounting/concurrent-retry.test-support"
import { endEmployment } from "@tests/company/end-employment.test-support"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"
import { seedSystemStepUpGrant } from "@tests/system/seed-system-step-up-grant.test-support"
import { insertPendingAttachment } from "@tests/system/insert-pending-attachment.test-support"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"

const root = "accounting/expenses"
const procedure = "expense_review@1"
const everything = [
  "counterparty:read",
  "counterparty:write",
  "organization:read",
  "tax:read",
  "tax:write",
  "expense:read",
  "expense:write",
]
const journal = ["journal:read", "journal:write", "journal:chart", "journal:close"]

type Json = Record<string, unknown>
type Listed = Json & {
  id: string
  revision: number
  status: string
  actor_account_id: string
  total_minor: number
  purpose: string
  approval_payload: Json | null
  inputs: { attached_on: string; input_days: number }[]
  supplier: Json
  tax_result: { rounding: string; groups: Json[]; tax_minor: number; total_minor: number }
  deductions: { group: number; rule_version: string; reason: string; portions: Json[] }[]
  tax_period: Json | null
}

const supplierParty = {
  id: crypto.randomUUID(),
  name: "Example Supplier",
  status: "active",
  relationships: [{ role: "supplier", starts_on: null, ends_on: null }],
  expected_revision: 0,
  reason: "Register",
}
const counterparty = { id: supplierParty.id, revision: 1, name: supplierParty.name }

const line = (amount: number, stated: number | null, extra: Json = {}) => ({
  category: "standard",
  amount_minor: amount,
  stated_tax_minor: stated,
  transitional: null as Json | null,
  ...extra,
})
const expense = (evidence: Json[], extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  spent_on: "2027-04-10",
  payee: {
    name: "Example Cafe",
    registration_number: "T1234567890123",
    counterparty: null,
  } as Json,
  purpose: "Meeting with a customer",
  account_code: null as string | null,
  lines: [line(1100, 100)],
  evidence,
  corrects: null as Json | null,
  note: null as string | null,
  status: "draft",
  change: { type: "drafted" } as Json,
  reason: "Claim",
  ...extra,
})

async function setup(
  options: {
    features?: string
    permissions?: string[]
    accounts?: string
    period?: string | null
    months?: string
  } = {},
) {
  const api = await employedApiFixture(
    "/",
    options.features ?? "counterparty,organization,tax,expense",
    options.permissions ?? everything,
    0,
    {
      ...(options.accounts === undefined ? {} : { EXPENSE_JOURNAL_ACCOUNTS: options.accounts }),
      ...(options.months ? { EXPENSE_TAX_PERIOD_MONTHS: options.months } : {}),
      ...(options.period === null ? {} : { EXPENSE_TAX_PERIOD_START: options.period ?? "04-01" }),
    },
  )
  const { subjectOf, fixture, db, call, person } = api
  const today = new ResolveCompanyBusinessDateService().resolve({
    now: fixture.context.env.NOW!,
    timeZone: "Asia/Tokyo",
  }) as string
  const hash = () => crypto.randomUUID().replaceAll("-", "").padEnd(64, "0")
  /** 立て替えた本人の添付を一つ作る。同じハッシュを渡すと、同じ内容の証憑を別に読み込んだものになる。 */
  const upload = async (sha256 = hash(), extra: Json = {}, owner = person) => {
    const id = crypto.randomUUID()
    await insertPendingAttachment(db, {
      id,
      ownerAccountId: owner.accountId,
      fileName: "receipt.pdf",
      plaintextSha256: sha256,
      at: fixture.at,
    })
    return {
      attachment_id: id,
      sha256,
      file_name: "receipt.pdf",
      content_type: "application/pdf",
      byte_size: 100,
      form: "scan",
      received_on: today,
      ...extra,
    }
  }
  expect((await call("external/counterparties", await subjectOf(supplierParty))).status).toBe(200)
  const review = await prepareReview(fixture, call, "expense_review")
  /** 精算の担当者。立て替えた本人とも承認する二人とも別の、在籍する従業員。 */
  const settler = fixture.people[3]!
  const settlerRole = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:settle','custom','Settle',0,0)",
      )
      .bind(settlerRole),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), settler.accountId, settlerRole),
    ...[
      "expense:read",
      "expense:write",
      "expense:settle",
      "tax:read",
      "counterparty:read",
      ...journal,
    ].map((key) =>
      db
        .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
        .bind(settlerRole, key),
    ),
  ])
  type As = typeof person
  const send = (body: unknown, options: { key?: string; as?: As } = {}) =>
    call(root, body, options.key, undefined, procedure, options.as ?? person)
  const read = async (query = "", as: As = person) => {
    const response = await call(`${root}${query}`, undefined, undefined, undefined, undefined, as)
    expect(response.status, await response.clone().text()).toBe(200)
    return ((await response.json()) as { data: Listed[] }).data
  }
  const listed = async (id: string, as: As = person) => (await read(`?id=${id}`, as))[0]!
  /** 申請を作り、本人以外の二人が承認する。 */
  const decide = async (payload: Json, as: As = person) => {
    const response = await call(
      review.applications,
      { template_code: "expense_review", payload },
      undefined,
      undefined,
      undefined,
      as,
    )
    expect(response.status, await response.clone().text()).toBe(201)
    const application = (await response.json()) as { id: number; decision_target: unknown }
    await review.approve(application, 1)
    await review.approve(application, 2)
    return application.id
  }
  const next = async (
    draft: Json & { id: string },
    change: Json,
    reason = "Next",
    reader: As = person,
  ) => {
    const current = await listed(draft.id, reader)
    return {
      ...draft,
      expected_revision: current.revision,
      status:
        change.type === "approved"
          ? "approved"
          : change.type === "reimbursed"
            ? "reimbursed"
            : change.type === "voided"
              ? "voided"
              : change.type === "discarded"
                ? "discarded"
                : "draft",
      change,
      reason,
    }
  }
  /** 承認を受けて、下書きの版を承認の版にする本文。 */
  const approving = async (draft: Json & { id: string }) => {
    const current = await listed(draft.id)
    return next(draft, {
      type: "approved",
      application_number: await decide(current.approval_payload!),
    })
  }
  /** 下書きを保存し、承認を受けて承認の版にする。 */
  const claim = async (draft: Json & { id: string }) => {
    const drafted = await send(draft)
    expect(drafted.status, await drafted.clone().text()).toBe(200)
    const approved = await send(await approving(draft))
    expect(approved.status, await approved.clone().text()).toBe(200)
    return listed(draft.id)
  }
  return {
    ...api,
    today,
    upload,
    review,
    settler,
    send,
    read,
    listed,
    decide,
    next,
    approving,
    claim,
  }
}

test("経費は機能と権限を確かめ、消費税と取引先の参照には各所有者の権限を求める", async () => {
  const reader = await employedApiFixture("/", "tax,expense", ["expense:write"], 0)
  expect((await reader.call(root)).status).toBe(403)
  expect((await reader.call(root, undefined, undefined, "tax")).status).toBe(404)
  const withoutTax = await setup({ permissions: everything.filter((key) => key !== "tax:read") })
  const tax = await withoutTax.send(expense([await withoutTax.upload()]))
  expect(tax.status).toBe(403)
  expect(await tax.text()).toContain("tax_reference_forbidden")
  const withoutParty = await setup({
    permissions: everything.filter((key) => key !== "counterparty:read"),
  })
  const party = await withoutParty.send(
    expense([await withoutParty.upload()], {
      payee: { name: "Example Supplier", registration_number: null, counterparty },
    }),
  )
  expect(party.status).toBe(403)
  expect(await party.text()).toContain("counterparty_reference_forbidden")
})

test("支払先の取引先は支払った日に有効な仕入先の最新の版に限り、再送は後の変更によらず同じ版を返す", async () => {
  const { send, upload, call, subjectOf } = await setup()
  const payee = {
    name: "Example Supplier",
    registration_number: "T1234567890123",
    counterparty: counterparty as Json,
  }
  const claimed = expense([await upload()], { payee })
  const key = crypto.randomUUID()
  expect((await send(claimed, { key })).status).toBe(200)
  const renamed = {
    ...(await subjectOf(supplierParty)),
    expected_revision: 1,
    name: "Renamed Supplier",
    relationships: [{ role: "supplier", starts_on: null, ends_on: "2027-04-30" }],
  }
  const changed = await call("external/counterparties", renamed)
  expect(changed.status, await changed.clone().text()).toBe(200)
  const outdated = await send(expense([await upload()], { payee }))
  expect(outdated.status).toBe(409)
  expect(await outdated.text()).toContain("expense_supplier_outdated")
  const current = {
    ...payee,
    counterparty: { ...counterparty, revision: 2, name: renamed.name },
  }
  const inactive = await send(expense([await upload()], { payee: current, spent_on: "2027-05-01" }))
  expect(inactive.status).toBe(409)
  expect(await inactive.text()).toContain("expense_supplier_inactive")
  expect((await send(expense([await upload()], { payee: current }))).status).toBe(200)
  const replay = await send(claimed, { key })
  expect(await replay.json()).toEqual({ id: claimed.id, revision: 1 })
})

test("税率の混在する領収書は税率ごとに一回だけ割り戻し、書かれた税額を再現する端数処理を選ぶ", async () => {
  const { send, listed, upload } = await setup()
  const subscription = {
    type: "subscription",
    concluded_on: "2026-12-01",
    received_on: "2027-03-20",
  }
  const draft = expense([await upload()], {
    lines: [
      line(1100, 100),
      line(1010, 10, { category: "reduced_food" }),
      line(1080, 80, { category: "reduced_food", transitional: subscription }),
    ],
  })
  expect(await (await send(draft)).json()).toEqual({ id: draft.id, revision: 1 })
  const saved = await listed(draft.id)
  expect(saved.total_minor).toBe(3190)
  expect(saved.tax_result.groups).toMatchObject([
    { rate_percent: 10, total_minor: 1100, tax_minor: 100, lines: [0] },
    { rate_percent: 8, reduced: true, total_minor: 1080, tax_minor: 80, lines: [2] },
    { rate_percent: 1, reduced: true, total_minor: 1010, tax_minor: 10, lines: [1] },
  ])
  expect(saved.supplier).toEqual({
    status: "registered",
    registration_number: "T1234567890123",
    basis: "receipt",
    profile: null,
  })
  expect(saved.deductions.map((item) => item.reason)).toEqual([
    "registered",
    "registered",
    "registered",
  ])
  expect(saved.tax_period).toBeNull()
  // 端数を切り上げた領収書は切り上げを選び、どの端数処理でも再現できない税額は記録しない。
  const ceil = expense([await upload()], { lines: [line(1099, 100)] })
  expect((await send(ceil)).status).toBe(200)
  expect((await listed(ceil.id)).tax_result.rounding).toBe("ceil")
  const wrong = await send(expense([await upload()], { lines: [line(1100, 90)] }))
  expect(wrong.status).toBe(409)
  expect(await wrong.text()).toContain("expense_tax_mismatch")
  const early = await send(expense([await upload()], { spent_on: "2019-09-30" }))
  expect(early.status).toBe(409)
  expect(await early.text()).toContain("expense_tax_invalid")
})

test("登録の無い相手からの仕入は支払った日の版で控除の割合を選び、2028年10月1日に50%へ切り替える", async () => {
  const { send, listed, upload, call } = await setup()
  const unregistered = (spent_on: string, extra: Json = {}) =>
    upload().then((evidence) =>
      expense([evidence], {
        spent_on,
        payee: { name: "Street Stall", registration_number: null, counterparty: null },
        lines: [line(10000, null)],
        ...extra,
      }),
    )
  const before = await unregistered("2028-09-30")
  const after = await unregistered("2028-10-01")
  for (const draft of [before, after]) {
    expect((await send(draft)).status).toBe(200)
  }
  expect((await listed(before.id)).deductions).toMatchObject([
    {
      rule_version: "2026-10-01",
      reason: "unregistered",
      portions: [{ inclusive_minor: 10000, ratio: { numerator: 70, denominator: 100 } }],
    },
  ])
  expect((await listed(after.id)).deductions).toMatchObject([
    {
      rule_version: "2028-10-01",
      portions: [{ inclusive_minor: 10000, ratio: { numerator: 50, denominator: 100 } }],
    },
  ])
  expect((await listed(after.id)).tax_period).toEqual({
    starts_on: "2028-04-01",
    prior_inclusive_minor: 0,
  })
  // 取引先を指す支払先は、課税期間に同じ取引先へ立て替えた他の経費を上限の累計に数える。
  const payee = { name: "Example Supplier", registration_number: null, counterparty }
  const first = await unregistered("2028-05-01", { payee })
  const second = await unregistered("2028-06-01", { payee })
  for (const draft of [first, second]) {
    expect((await send(draft)).status).toBe(200)
  }
  expect((await listed(second.id)).tax_period).toEqual({
    starts_on: "2028-04-01",
    prior_inclusive_minor: 10000,
  })
  // 同じ相手への二つの同日の下書き。先に確定した合計を数え直すまで二つ目を記録しない。
  const drafts = await Promise.all([
    unregistered("2028-07-01", { payee }),
    unregistered("2028-07-01", { payee }),
  ])
  const responses = await Promise.all(drafts.map((draft) => send(draft)))
  for (const [index, response] of responses.entries()) {
    if (response.status === 409) {
      expect(await response.text()).toContain("expense_tax_period_conflict")
      expect((await send(drafts[index]!)).status).toBe(200)
    } else {
      expect(response.status).toBe(200)
    }
  }
  const totals = await Promise.all(
    drafts.map(async (draft) => (await listed(draft.id)).tax_period!.prior_inclusive_minor),
  )
  expect(totals.sort((left, right) => Number(left) - Number(right))).toEqual([20000, 30000])
  // 取引先の登録情報がある支払先は、その日の登録と領収書の登録番号が一致しなければ記録しない。
  const profile = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Supplier",
    subject: {
      type: "counterparty",
      counterparty_id: counterparty.id,
      counterparty_revision: 1,
      counterparty_name: counterparty.name,
    },
    taxable: "taxable",
    registrations: [{ number: "T9876543210987", effective_on: "2023-10-01", expires_on: null }],
    confirmation: { checked_on: "2026-12-01", source: "public_registry", note: null },
    invoice_rounding: null,
    status: "active",
    change: { type: "registered" },
    reason: "Register",
  }
  expect((await call("accounting/taxes/profiles", profile)).status).toBe(200)
  const absent = await send(await unregistered("2028-07-01", { payee }))
  expect(absent.status).toBe(409)
  expect(await absent.text()).toContain("expense_registration_mismatch")
  const mismatch = await send(
    await unregistered("2028-07-01", {
      payee: { ...payee, registration_number: "T1234567890123" },
      lines: [line(1100, 100)],
    }),
  )
  expect(mismatch.status).toBe(409)
  expect(await mismatch.text()).toContain("expense_registration_mismatch")
  const matched = await unregistered("2028-07-01", {
    payee: { ...payee, registration_number: "T9876543210987" },
    lines: [line(1100, 100)],
  })
  expect((await send(matched)).status).toBe(200)
  expect((await listed(matched.id)).supplier).toMatchObject({
    status: "registered",
    basis: "profile",
  })
  const unset = await setup({ period: null })
  const missing = await unset.send(
    expense([await unset.upload()], {
      payee: { name: "Street Stall", registration_number: null, counterparty: null },
    }),
  )
  expect(missing.status).toBe(503)
  expect(await missing.text()).toContain("expense_tax_period_unavailable")
})

test("登録先・非課税・前年度の金額を除き、短縮課税期間をまたぐ消費税の上限は年間で照合する", async () => {
  const { send, listed, upload, approving, next, claim, settler, decide, read } = await setup({
    months: "3",
  })
  const payee = { name: counterparty.name, registration_number: null, counterparty }
  const draft = async (spent_on: string, lines: Json[], extra: Json = {}) =>
    expense([await upload()], { spent_on, payee, lines, ...extra })
  const full = [
    { portions: [{ inclusive_minor: 10000, ratio: { numerator: 70, denominator: 100 } }] },
  ]

  for (const entry of [
    await draft("2027-03-31", [line(100000000, null)]),
    await draft("2027-04-01", [line(100000000, null, { category: "exempt" })]),
    await draft("2027-05-01", [line(100000000, null)], {
      payee: { ...payee, registration_number: "T1234567890123" },
    }),
  ]) {
    const result = await send(entry)
    expect(result.status, await result.clone().text()).toBe(200)
  }

  const later = await draft("2027-07-01", [line(10000, null)])
  expect((await send(later)).status).toBe(200)
  expect(await listed(later.id)).toMatchObject({
    tax_period: { year_starts_on: "2027-04-01", starts_on: "2027-07-01", prior_inclusive_minor: 0 },
    deductions: full,
    deduction_review: { state: "current", deductions: full },
  })
  const approval = await approving(later)

  const backdated = await draft("2027-06-30", [
    line(99995000, null),
    line(30000, null, { category: "exempt" }),
  ])
  await claim(backdated)
  const split = [
    {
      portions: [
        { inclusive_minor: 5000, ratio: { numerator: 70 } },
        { inclusive_minor: 5000, ratio: { numerator: 0 } },
      ],
    },
  ]
  expect(await listed(later.id)).toMatchObject({
    deductions: full,
    approval_payload: null,
    deduction_review: { state: "changed", deductions: split },
  })
  const stale = await send(approval)
  expect(stale.status, await stale.clone().text()).toBe(409)
  expect(await stale.text()).toContain("expense_tax_period_conflict")
  expect((await send(await next(later, { type: "revised" }))).status).toBe(200)
  expect((await send(await approving(later))).status).toBe(200)
  expect(await listed(later.id)).toMatchObject({
    tax_period: { prior_inclusive_minor: 99995000 },
    deductions: split,
  })
  const number = await decide((await listed(backdated.id, settler)).approval_payload!, settler)
  const voided = await send(await next(backdated, { type: "voided", application_number: number }), {
    as: settler,
  })
  expect(voided.status, await voided.clone().text()).toBe(200)
  expect(await listed(later.id)).toMatchObject({
    status: "approved",
    deductions: split,
    deduction_review: { state: "changed", deductions: full },
  })
  expect(await read("?id=" + later.id + "&history=true")).toMatchObject([
    { revision: 3, deductions: split, deduction_review: null },
    { revision: 2, deductions: split, deduction_review: null },
    { revision: 1, deductions: full, deduction_review: null },
  ])
})

test("他の従業員の経費を含む累計と上限の内訳は精算担当者だけが照合できる", async () => {
  const { send, listed, upload, settler, read } = await setup()
  const payee = { name: counterparty.name, registration_number: null, counterparty }
  const earlier = expense([await upload(undefined, {}, settler)], {
    payee,
    spent_on: "2027-04-01",
    lines: [line(99999500, null)],
  })
  expect((await send(earlier, { as: settler })).status).toBe(200)
  const own = expense([await upload()], { payee })
  expect((await send(own)).status).toBe(200)
  expect(await listed(own.id, settler)).toMatchObject({
    tax_period: { prior_inclusive_minor: 99999500 },
  })
  const masked = { tax_period: { prior_inclusive_minor: null }, deductions: [] }
  expect(await listed(own.id)).toMatchObject({
    ...masked,
    deduction_review: { state: "restricted", deductions: null },
  })
  expect(await read("?id=" + own.id + "&history=true")).toMatchObject([masked])
})

test("申請した後に直した下書きは古い申請では承認できず、承認した経費は直せない", async () => {
  const { send, listed, upload, approving, decide, next } = await setup()
  const draft = expense([await upload()])
  expect((await send(draft)).status).toBe(200)
  const submitted = await approving(draft)
  const revised = { ...draft, purpose: "Meeting with a supplier" }
  expect((await send(await next(revised, { type: "revised" }, "Fix the purpose"))).status).toBe(200)
  const stale = await send({
    ...revised,
    expected_revision: 2,
    status: "approved",
    change: submitted.change,
    reason: "Approved",
  })
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("expense_approval_invalid")
  const current = await listed(draft.id)
  expect(current.approval_payload).toMatchObject({
    expense_action: "approve",
    expense_record_revision: 2,
  })
  const number = await decide(current.approval_payload!)
  const approval = await next(revised, { type: "approved", application_number: number })
  // 同時に二つ記録しても一つだけが通り、同じ本文と冪等キーの再送は保存済みの版を返す。
  const keys = [crypto.randomUUID(), crypto.randomUUID()] as const
  const [one, two] = await Promise.all(keys.map((key) => send(approval, { key })))
  expect([one!.status, two!.status].sort((a, b) => a - b)).toEqual([200, 409])
  const key = one!.status === 200 ? keys[0] : keys[1]
  expect(await (await send(approval, { key })).json()).toEqual({ id: draft.id, revision: 3 })
  const reused = await send({ ...approval, reason: "Other" }, { key })
  expect(reused.status).toBe(409)
  expect(await reused.text()).toContain("idempotency_key_reused")
  const after = await send(
    await next({ ...revised, purpose: "Changed after approval" }, { type: "revised" }),
  )
  expect(after.status).toBe(409)
  expect(await after.text()).toContain("expense_final")
})

test("同じ証憑は二つの経費で申請せず、取り下げた経費の証憑は申請し直せる", async () => {
  const { send, upload, next } = await setup()
  const evidence = await upload()
  const first = expense([evidence])
  expect((await send(first)).status).toBe(200)
  const sameAttachment = await send(expense([evidence]))
  expect(sameAttachment.status).toBe(409)
  expect(await sameAttachment.text()).toContain("expense_evidence_invalid")
  const copy = await upload(evidence.sha256)
  const second = expense([copy])
  const duplicated = await send(second)
  expect(duplicated.status).toBe(409)
  expect(await duplicated.text()).toContain("expense_receipt_claimed")
  const twice = await send(expense([copy, { ...copy, attachment_id: crypto.randomUUID() }]))
  expect(twice.status).toBe(400)
  // 証憑は外せず、後ろに足すだけ。
  const removed = await send(await next({ ...first, evidence: [copy] }, { type: "revised" }))
  expect(removed.status).toBe(409)
  expect((await send(await next(first, { type: "discarded" }, "Duplicate"))).status).toBe(200)
  expect((await send(second)).status).toBe(200)
})

test("承認した経費は締めた期間の日付でも仕訳の下書きを作り、計上は拒否し、払い戻しの記録からも下書きを作る", async () => {
  const api = await setup({
    features: "counterparty,organization,tax,expense,journal",
    permissions: [...everything, ...journal],
    accounts: "expense=600,payable=210,cash=100",
  })
  const { send, upload, claim, approving, next, db, call, fixture, person, settler } = api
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
      { "x-system-step-up": token },
    )
  const approvedEntry = async (resource: "entries" | "periods", id: string) => {
    const response = await call(`accounting/journals/${resource}?id=${id}`)
    const body = (await response.json()) as { data: Listed[] }
    const application = await books.submit(body.data[0]!.approval_payload!)
    await books.approve(application, 1)
    await books.approve(application, 2)
    return application.id
  }
  const unconfigured = expense([await upload()])
  expect((await send(unconfigured)).status).toBe(200)
  const missing = await send(await approving(unconfigured))
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("journal_account_invalid")
  for (const [code, name, category] of [
    ["100", "Cash", "asset"],
    ["210", "Accrued expenses", "liability"],
    ["600", "Meeting expenses", "expense"],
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
  const evidence = await upload()
  const draft = expense([evidence], {
    lines: [line(1100, 100), line(1010, 10, { category: "reduced_food" })],
  })
  const approved = await claim(draft)
  const drafts = async (record: string, context: string) =>
    (
      await db
        .prepare(
          "SELECT snapshot_json FROM journal_entry_revisions WHERE json_extract(snapshot_json, '$.source.record_id') = ? AND json_extract(snapshot_json, '$.source.context') = ?",
        )
        .bind(record, context)
        .all<{ snapshot_json: string }>()
    ).results.map((row) => JSON.parse(row.snapshot_json) as Json & { id: string })
  const prior = expense([await upload()], { spent_on: "2027-03-31" })
  await claim(prior)
  const [original] = await drafts(prior.id, "expense")
  const originalPosting: Json = {
    ...original,
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: await approvedEntry("entries", original!.id) },
    reason: "Approved",
  }
  for (const key of ["total_minor", "prepared_by", "approval", "tax_result"]) {
    delete originalPosting[key]
  }
  const posted = await ledger("entries", originalPosting)
  expect(posted.status, await posted.clone().text()).toBe(200)
  const current = await api.listed(prior.id, settler)
  const number = await api.decide(current.approval_payload!, settler)
  const voided = await send(
    await next(prior, { type: "voided", application_number: number }, "Cancelled"),
    { as: settler },
  )
  expect(voided.status, await voided.clone().text()).toBe(200)
  expect(await drafts(prior.id, "expense_void")).toMatchObject([
    {
      status: "draft",
      corrects: { entry_id: original!.id, kind: "reversal" },
      lines: [
        { side: "credit", account_code: "600", amount_minor: 1100 },
        { side: "debit", account_code: "210", amount_minor: 1100 },
      ],
    },
  ])
  const waiting = expense([await upload()], { spent_on: "2027-03-30" })
  await claim(waiting)
  const [pending] = await drafts(waiting.id, "expense")
  const attempt: Json = {
    ...pending,
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: await approvedEntry("entries", pending!.id) },
    reason: "Approved",
  }
  for (const key of ["total_minor", "prepared_by", "approval", "tax_result"]) {
    delete attempt[key]
  }
  const reversed = await api.decide(
    (await api.listed(waiting.id, settler)).approval_payload!,
    settler,
  )
  const cancelled = await send(
    await next(waiting, { type: "voided", application_number: reversed }, "Cancelled"),
    { as: settler },
  )
  expect(cancelled.status, await cancelled.clone().text()).toBe(200)
  const stale = await ledger("entries", attempt)
  expect(stale.status).toBe(409)
  expect(await stale.text()).toContain("journal_entry_revision_conflict")
  // 計上していない下書きは、経費と一緒に取り消す。
  expect(await drafts(waiting.id, "expense")).toMatchObject([
    { status: "draft" },
    { status: "discarded", reason: "元の計上の取消" },
  ])
  expect(await drafts(waiting.id, "expense_void")).toEqual([])
  const [entry] = await drafts(approved.id, "expense")
  expect(entry).toMatchObject({
    status: "draft",
    entry_date: "2027-04-10",
    source: { context: "expense", record_id: approved.id, revision: 2 },
    tax: { price_basis: "inclusive", rounding: "floor" },
    lines: [
      { side: "debit", account_code: "600", amount_minor: 1100 },
      { side: "debit", account_code: "600", amount_minor: 1010 },
      { side: "credit", account_code: "210", amount_minor: 2110 },
    ],
    evidence: [{ attachment_id: evidence.attachment_id, sha256: evidence.sha256 }],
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
  const reimbursement = {
    type: "reimbursed",
    reimbursed_on: "2027-05-10",
    method: "bank_transfer",
    reference: null,
  }
  const own = await send(await next(draft, reimbursement, "Reimbursed"))
  expect(own.status).toBe(403)
  const reimbursed = await next(draft, reimbursement, "Reimbursed")
  const key = crypto.randomUUID()
  await concurrentRetry(
    fixture.context.env,
    RecordExpense.prototype,
    /from "journal_entry_revisions"/i,
    () => send(reimbursed, { as: settler, key }),
  )
  expect(await drafts(approved.id, "expense_reimbursement")).toMatchObject([
    {
      entry_date: "2027-05-10",
      source: { context: "expense_reimbursement", record_id: approved.id, revision: 3 },
      lines: [
        { side: "debit", account_code: "210", amount_minor: 2110 },
        { side: "credit", account_code: "100", amount_minor: 2110 },
      ],
    },
  ])
})

test("退職した人は経費を申請できず、承認済みの経費の払い戻しと下書きの取り下げは精算の担当者が記録する", async () => {
  const { send, upload, claim, next, db, person, settler, listed } = await setup()
  const approvedDraft = expense([await upload()])
  await claim(approvedDraft)
  const pending = expense([await upload()])
  expect((await send(pending)).status).toBe(200)
  await endEmployment(db, person.employeeId)
  const retired = await send(expense([await upload()]))
  // 退職した人のセッションは、経費の権限を確かめる前に従業員として使えなくなる。
  expect(retired.status).toBe(401)
  expect(await retired.text()).toContain("employee is unavailable")
  const reimbursed = await send(
    await next(
      approvedDraft,
      { type: "reimbursed", reimbursed_on: "2027-05-10", method: "cash", reference: null },
      "Paid at the last day",
      settler,
    ),
    { as: settler },
  )
  expect(reimbursed.status, await reimbursed.clone().text()).toBe(200)
  expect((await listed(approvedDraft.id, settler)).actor_account_id).toBe(settler.accountId)
  const discarded = await send(await next(pending, { type: "discarded" }, "Left", settler), {
    as: settler,
  })
  expect(discarded.status).toBe(200)
  const revise = await send(await next(pending, { type: "revised" }, "Next", settler), {
    as: settler,
  })
  expect(revise.status).toBe(409)
})

test("承認した経費の取消は精算の担当者の申請の承認を受け、取り消した経費を指して証憑を結び直して申請し直す", async () => {
  const { send, upload, claim, next, listed, decide, settler } = await setup()
  const evidence = await upload()
  const draft = expense([evidence])
  await claim(draft)
  const current = await listed(draft.id, settler)
  expect(current.approval_payload).toMatchObject({ expense_action: "void" })
  const own = await send(
    await next(draft, { type: "voided", application_number: 1 }, "Wrong amount"),
  )
  expect(own.status).toBe(403)
  const number = await decide(current.approval_payload!, settler)
  const voided = await send(
    await next(draft, { type: "voided", application_number: number }, "Wrong amount"),
    { as: settler },
  )
  expect(voided.status, await voided.clone().text()).toBe(200)
  const replacement = expense([evidence], {
    lines: [line(1000, 90)],
    corrects: { expense_id: draft.id },
  })
  expect((await send(replacement)).status).toBe(200)
  const again = await send(
    expense([await upload()], { lines: [line(1000, 90)], corrects: { expense_id: draft.id } }),
  )
  expect(again.status).toBe(409)
  expect(await again.text()).toContain("expense_correction_invalid")
})

test("証憑は日付、金額、取引先で組み合わせて検索でき、本人以外の経費は監査の権限が無ければ返さない", async () => {
  const { send, read, upload, next, today, settler, db, fixture } = await setup()
  const payee = { name: "Example Supplier", registration_number: "T1234567890123", counterparty }
  const small = expense([await upload()], { spent_on: "2027-04-05", payee })
  const large = expense([await upload(undefined, { form: "electronic" })], {
    spent_on: "2027-04-20",
    lines: [line(22000, 2000)],
  })
  for (const draft of [small, large]) {
    expect((await send(draft)).status).toBe(200)
  }
  const ids = (rows: Listed[]) => rows.map((row) => row.id).sort()
  expect(ids(await read("?from=2027-04-01&to=2027-04-10"))).toEqual([small.id])
  expect(ids(await read("?min_minor=2000"))).toEqual([large.id])
  expect(ids(await read(`?counterparty_id=${counterparty.id}&max_minor=1100`))).toEqual([small.id])
  expect(ids(await read("?search=example%20supplier"))).toEqual([small.id])
  expect(ids(await read("?scan_input_over=0"))).toEqual([])
  expect((await read(`?id=${small.id}`))[0]!.inputs).toEqual([
    { attached_on: today, input_days: 0 },
  ])
  // 訂正の履歴は版ごとに元の値と記録した人を残す。
  const revised = { ...small, purpose: "Corrected purpose" }
  expect((await send(await next(revised, { type: "revised" }, "Read again"))).status).toBe(200)
  const history = await read(`?id=${small.id}&history=true`)
  expect(history.map((row) => [row.revision, row.purpose])).toEqual([
    [2, "Corrected purpose"],
    [1, "Meeting with a customer"],
  ])
  // 精算の権限を持つ人は全員の経費を、参照の権限だけの人は自分の経費だけを読む。
  expect(ids(await read("", settler))).toEqual([large.id, small.id].sort())
  const reader = fixture.people[1]!
  const role = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:reader','custom','Reader',0,0)",
      )
      .bind(role),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), reader.accountId, role),
    db
      .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
      .bind(role, "expense:read"),
  ])
  expect(await read("", reader)).toEqual([])
  expect(await read(`?id=${small.id}&history=true`, reader)).toEqual([])
})

test("データベースも版の書き換え、証憑の取り外し、本人の払い戻しの記録、保持した証憑の解放を拒否する", async () => {
  const { claim, send, upload, db, person } = await setup()
  const draft = expense([await upload()])
  await claim(draft)
  const row = await db
    .prepare("SELECT snapshot_json FROM expense_revisions WHERE record_id = ? AND revision = 2")
    .bind(draft.id)
    .first<{ snapshot_json: string }>()
  const approved = JSON.parse(row!.snapshot_json) as Json
  const insert = (snapshot: Json) =>
    db
      .prepare(
        "INSERT INTO expense_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        draft.id,
        3,
        person.accountId,
        "request",
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  const reimbursed = {
    ...approved,
    expected_revision: 2,
    status: "reimbursed",
    change: { type: "reimbursed", reimbursed_on: "2027-05-10", method: "cash", reference: null },
  }
  await expect(insert(reimbursed)).rejects.toThrow(/expense_self_settlement/)
  await expect(insert({ ...reimbursed, purpose: "Changed" })).rejects.toThrow(
    /expense_content_changed/,
  )
  await expect(
    db
      .prepare("UPDATE expense_revisions SET request_id = 'x' WHERE record_id = ?")
      .bind(draft.id)
      .run(),
  ).rejects.toThrow(/catalog_revision_immutable/)
  await expect(
    db.prepare("DELETE FROM expense_receipts WHERE expense_id = ?").bind(draft.id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  const other = expense([await upload()])
  expect((await send(other)).status).toBe(200)
  const first = await db
    .prepare("SELECT snapshot_json FROM expense_revisions WHERE record_id = ? AND revision = 1")
    .bind(other.id)
    .first<{ snapshot_json: string }>()
  const snapshot = JSON.parse(first!.snapshot_json) as Json & { evidence: Json[]; inputs: Json[] }
  const replaced = await upload()
  await expect(
    db
      .prepare(
        "INSERT INTO expense_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) VALUES (?,?,?,?,?,?,?)",
      )
      .bind(
        other.id,
        2,
        person.accountId,
        "request",
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify({
          ...snapshot,
          expected_revision: 1,
          change: { type: "revised" },
          evidence: [replaced],
        }),
      )
      .run(),
  ).rejects.toThrow(/expense_evidence_removed/)
})

test("明細の案件と部門を確かめ、承認の仕訳を案件と部門ごとの行に分けて、部門ごとに貸借を合わせる", async () => {
  const { send, upload, claim, db, call, fixture, person } = await setup({
    features: "counterparty,organization,tax,expense,journal,project",
    permissions: [...everything, ...journal, "project:read", "project:write"],
    accounts: "expense=600,payable=210,cash=100",
  })
  const { organizationUnitId: unit } = await publishCompanyRoot(db, {
    actorAccountId: fixture.creator.accountId,
    recordedAt: fixture.at.getTime(),
  })
  const customer = {
    ...supplierParty,
    id: crypto.randomUUID(),
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
  }
  expect(
    (
      await call(
        "external/counterparties",
        await withOrganizationSubject(db, person.accountId, customer),
      )
    ).status,
  ).toBe(200)
  const project = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "project",
    name: "Example project",
    customer_id: customer.id,
    offering_id: null,
    owner_employee_id: person.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    work_items: [],
  }
  expect((await call("work/projects", project)).status).toBe(200)
  for (const [code, category] of [
    ["100", "asset"],
    ["210", "liability"],
    ["600", "expense"],
  ]) {
    const account = {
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
    }
    expect((await call("accounting/journals/accounts", account)).status).toBe(200)
  }
  for (const [extra, code] of [
    [{ project_id: crypto.randomUUID() }, "expense_project_unavailable"],
    [{ organization_id: crypto.randomUUID() }, "expense_organization_unavailable"],
  ] as const) {
    const refused = await send(expense([await upload()], { lines: [line(1100, 100, extra)] }))
    expect(refused.status).toBe(409)
    expect(await refused.text()).toContain(code)
  }
  const draft = expense([await upload()], {
    lines: [
      line(1100, null, { project_id: project.id, organization_id: unit }),
      line(2200, null, { project_id: project.id, organization_id: unit }),
      line(550, null),
    ],
  })
  await claim(draft)
  const entry = await db
    .prepare(
      "SELECT snapshot_json FROM journal_entry_revisions WHERE json_extract(snapshot_json, '$.source.record_id') = ?",
    )
    .bind(draft.id)
    .first<string>("snapshot_json")
  expect(JSON.parse(entry!)).toMatchObject({
    total_minor: 3850,
    lines: [
      { side: "debit", amount_minor: 3300, project_id: project.id, organization_id: unit },
      { side: "debit", amount_minor: 550 },
      { side: "credit", amount_minor: 3300, organization_id: unit },
      { side: "credit", amount_minor: 550 },
    ],
  })
  expect(
    (await db.prepare("SELECT status, project_id, amount_minor FROM expense_lines").all()).results,
  ).toEqual([
    { status: "approved", project_id: project.id, amount_minor: 1100 },
    { status: "approved", project_id: project.id, amount_minor: 2200 },
    { status: "approved", project_id: null, amount_minor: 550 },
  ])
})

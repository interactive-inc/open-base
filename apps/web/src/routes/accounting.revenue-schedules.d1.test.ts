import { prepareReview } from "@tests/prepare-review"
import { ReadMonthlyIncome } from "@open-base/core/accounting/journal/interface/queries/read-monthly-income"
import { expect, test, vi } from "vitest"
import {
  recorded,
  revenueLineOf,
  revenueScheduleOf,
} from "@open-base/core/accounting/revenue/test/revenue-schedule.test-support"
import { saleRecords } from "@tests/accounting/sale-records"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"

const root = "accounting/revenue-schedules"
const features =
  "counterparty,organization,offering,opportunity,quotation,order,contract,project,revenue"

type Json = Record<string, unknown>
type Row = Json & { id: string; revision: number; lines: Json[] }
type Fields = NonNullable<Parameters<typeof revenueScheduleOf>[0]>
type Options = Readonly<{
  as?: "accountant" | "marker" | "reader"
  key?: string
  now?: string
  enabled?: string
}>

/**
 * 予定を立てる人（accountant）、売上の計上だけを読んで記録する人（marker）、取引先と受注だけを読める人（reader）と、元の記録を用意する。
 * 試験の今日は、日本の2027年4月30日にする。
 */
async function setup() {
  const api = await employedApiFixture(
    "/",
    features,
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "offering:read",
      "offering:write",
      "opportunity:read",
      "quotation:read",
      "order:read",
      "contract:read",
      "project:read",
      "project:write",
      "revenue:read",
      "revenue:write",
    ],
    0,
  )
  const { db, fixture } = api
  const people = {
    accountant: api.person,
    marker: fixture.people[2]!,
    reader: fixture.people[3]!,
  }
  await grantPermissions(db, people.marker.accountId, ["revenue:read", "revenue:write"])
  await grantPermissions(db, people.reader.accountId, ["counterparty:read", "order:read"])

  const records = await saleRecords(api)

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
  const save = async (body: Json, options?: Options) => {
    const response = await call(root, body, options)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "", options?: Options) => {
    const response = await call(`${root}?${query}`, undefined, options)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Row[] }).data
  }
  const scheduleOf = (extra: Fields = {}) =>
    revenueScheduleOf({
      counterparty: { id: records.party.id, revision: 1, name: records.party.name },
      ...extra,
    })

  /** 受注の、明細の番号まで指した元の記録。 */
  const orderLine = async (line_number = 1) => ({ ...(await records.order()).basis, line_number })

  /** 受注と、その一つ目の明細を引き受ける案件を作る操作。 */
  const allocated = async () => {
    const offering = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Website",
      code: "WEB",
      type: "service",
      status: "active",
      reason: "Register",
    }
    expect((await call("catalog/offerings", offering)).status).toBe(200)
    const { basis } = await records.order(undefined, offering.id)
    return {
      line: { ...basis, line_number: 1 },
      takeOver: () =>
        records.project({
          offering_id: offering.id,
          allocation: { order_id: basis.id, line_number: 1, quantity: 1 },
        }),
    }
  }

  return { ...api, ...records, call, save, list, scheduleOf, orderLine, allocated }
}

const recording = { change: { type: "recorded" as const }, reason: "Closed the month" }
const revising = { change: { type: "revised" as const }, reason: "Changed the schedule" }
const basisTaken = { status: 409, error: "revenue_schedule_basis_taken" }
const saleTaken = { status: 409, error: "revenue_schedule_sale_taken" }

test("同じ案件の二か月を一度だけ仕訳にし、予定に戻した月だけ下書きを破棄し、計上後は逆仕訳を作る", async () => {
  const env = { REVENUE_JOURNAL_ACCOUNTS: "offset=130,revenue=400", INVOICE_JOURNAL_ACCOUNTS: "" }
  const api = await employedApiFixture(
    "/",
    features + ",journal,tax,invoice",
    [
      "revenue:read",
      "revenue:write",
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "project:write",
      "project:read",
      "journal:read",
      "journal:chart",
    ],
    0,
    env,
  )
  const records = await saleRecords(api)
  const project = await records.project()
  const draft = revenueScheduleOf({
    counterparty: { id: records.party.id, revision: 1, name: records.party.name },
    basis: project,
    lines: [revenueLineOf("2026-04"), revenueLineOf("2026-05")],
  })
  const first = {
    ...draft,
    expected_revision: 1,
    ...recording,
    lines: draft.lines.map((line) => ({
      ...line,
      status: "recorded",
      recorded_on: line.month + "-20",
    })),
  }
  expect((await api.call(root, draft)).status).toBe(200)
  expect((await api.call(root, first)).status).toBe(403)
  await api.grant("journal:write").run()
  env.INVOICE_JOURNAL_ACCOUNTS = "receivable=130,revenue=400,tax=240,cash=100"
  expect(await (await api.call(root, first)).json()).toMatchObject({
    error: "revenue_journal_source_conflict",
  })
  env.INVOICE_JOURNAL_ACCOUNTS = ""
  env.REVENUE_JOURNAL_ACCOUNTS = "offset=130,revenue=130"
  expect((await api.call(root, first)).status).toBe(503)
  env.REVENUE_JOURNAL_ACCOUNTS = "offset=130,revenue=400"
  expect((await api.call(root, first)).status).toBe(409)
  const books = "accounting/journals/"
  for (const [code, category] of [
    ["130", "asset"],
    ["400", "revenue"],
  ]) {
    const result = await api.call(books + "accounts", {
      id: crypto.randomUUID(),
      expected_revision: 0,
      code,
      name: code,
      category,
      valid_from: "2020-01-01",
      valid_until: null,
      sub_accounts: [],
      status: "active",
      change: { type: "registered" },
      reason: "Register",
    })
    expect(result.status, await result.clone().text()).toBe(200)
  }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    const response = await api.call(root, first, key)
    expect(await response.json()).toEqual({ id: draft.id, revision: 2 })
  }
  const entries = async () => {
    const result = await api.call(books + "entries")
    return ((await result.json()) as { data: Row[] }).data
  }
  const rows = await entries()
  expect(rows).toHaveLength(2)
  for (const month of ["2026-04", "2026-05"]) {
    expect(rows.find((row) => row.entry_date === month + "-20")).toMatchObject({
      status: "draft",
      source: { context: "revenue_month", record_id: draft.id + ":" + month + ":2", revision: 2 },
      lines: [
        { side: "debit", amount_minor: 300000, account_code: "130" },
        { side: "credit", amount_minor: 300000, account_code: "400" },
      ],
    })
  }
  const reopen = {
    ...draft,
    expected_revision: 2,
    lines: [draft.lines[0], first.lines[1]],
    change: { type: "reopened" },
  }
  env.INVOICE_JOURNAL_ACCOUNTS = "receivable=130,revenue=400,tax=240,cash=100"
  const secondKey = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await api.call(root, reopen, secondKey)).json()).toEqual({
      id: draft.id,
      revision: 3,
    })
  }
  const pending = await entries()
  env.INVOICE_JOURNAL_ACCOUNTS = ""
  expect(pending).toHaveLength(2)
  expect(pending.find((row) => row.entry_date === "2026-04-20")).toMatchObject({
    status: "discarded",
  })
  const may = pending.find((row) => row.entry_date === "2026-05-20")!
  expect(may).toMatchObject({ status: "draft", revision: 1 })
  const review = await prepareReview(api.fixture, api.call, "journal_review")
  const application = await review.submit(may.approval_payload as Json)
  await review.approve(application, 1)
  await review.approve(application, 2)
  const stored = await api.db
    .prepare("SELECT snapshot_json FROM journal_entry_revisions WHERE record_id=? AND revision=1")
    .bind(may.id)
    .first<string>("snapshot_json")
  const posted: Json = {
    ...JSON.parse(stored!),
    expected_revision: 1,
    status: "posted",
    change: { type: "posted", application_number: application.id },
    reason: "Approved",
  }
  for (const property of ["total_minor", "prepared_by", "approval", "tax_result"]) {
    delete posted[property]
  }
  const result = await api.call(books + "entries", posted, undefined, undefined, "journal_review@1")
  expect(result.status, await result.clone().text()).toBe(200)
  const cancel = { ...draft, expected_revision: 3, change: { type: "reopened" } }
  const thirdKey = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await api.call(root, cancel, thirdKey)).json()).toEqual({
      id: draft.id,
      revision: 4,
    })
  }
  const final = await entries()
  expect(final).toHaveLength(3)
  expect(final.find((row) => row.status === "draft")).toMatchObject({
    source: { context: "revenue_month_void", record_id: draft.id + ":2026-05:4" },
    corrects: { kind: "reversal", entry_id: may.id },
    lines: [
      { side: "credit", amount_minor: 300000 },
      { side: "debit", amount_minor: 300000 },
    ],
  })
  expect(await (await api.call(root, { ...first, expected_revision: 4 })).json()).toMatchObject({
    error: "revenue_journal_reversal_pending",
  })
  expect(await entries()).toHaveLength(3)
})

test("機能と権限の無い人には、計上の有無も中身も見せない", async () => {
  const { call, save, scheduleOf, orderLine, party } = await setup()
  const schedule = scheduleOf({ total_minor: 7654321 })
  const totals = `${root}/totals?from=2027-04&to=2027-05`
  expect(await save(schedule)).toEqual({ status: 200, id: schedule.id, revision: 1 })

  for (const enabled of ["counterparty,organization", "revenue,organization"]) {
    expect((await call(root, undefined, { enabled })).status).toBe(404)
    expect((await call(totals, undefined, { enabled })).status).toBe(404)
  }
  const as = "reader" as const
  expect((await call(root, undefined, { as })).status).toBe(403)
  expect((await call(totals, undefined, { as })).status).toBe(403)
  expect((await save(scheduleOf(), { as })).status).toBe(403)
  const text = await (
    await call(`external/counterparties?id=${party.id}&history=true`, undefined, { as })
  ).text()
  expect(text).toContain("Example Holdings")
  expect(text).not.toMatch(/7654321|revenue/i)

  // 元の記録と取引先を読めない人には、使えるかどうかも答えない。
  const line = await orderLine()
  expect(await save(scheduleOf({ basis: line }), { as: "marker" })).toMatchObject({
    status: 403,
    error: "counterparty_reference_forbidden",
  })
  for (const basis of [
    line,
    { type: "project" as const, id: line.id },
    { type: "contract" as const, id: line.id },
  ]) {
    expect(
      await save(scheduleOf({ basis }), { enabled: "counterparty,organization,revenue" }),
    ).toMatchObject({ status: 403, error: "revenue_schedule_basis_forbidden" })
  }
})

test("元の受注の明細、案件、契約は、同じ相手との、売上にできるものだけを受ける", async () => {
  const { call, save, scheduleOf, order, orderLine, contract, project } = await setup()
  const cancelled = await order()
  await cancelled.cancel()
  const stranger = crypto.randomUUID()
  for (const basis of [
    await orderLine(1),
    await orderLine(2),
    await contract(),
    // 終わった契約と完了した案件にも、最後の計上が残る。
    await contract({ status: "terminated" }),
    await project({ status: "completed" }),
  ]) {
    expect(await save(scheduleOf({ basis }))).toMatchObject({ status: 200 })
  }
  for (const basis of [
    // 受注の明細は二つなので、三つ目は無い。
    await orderLine(3),
    { ...cancelled.basis, line_number: 1 },
    { ...(await order(stranger)).basis, line_number: 1 },
    { type: "order" as const, id: stranger, line_number: 1 },
    await contract({ counterparty_role: "supplier" }),
    await contract({ status: "draft" }),
    await project({ status: "cancelled" }),
    { type: "project" as const, id: stranger },
  ]) {
    expect(await save(scheduleOf({ basis }))).toMatchObject({
      status: 409,
      error: "revenue_schedule_basis_unavailable",
    })
  }
  for (const basis of [(await order()).basis, { ...(await project()), line_number: 1 }]) {
    expect((await call(root, { ...scheduleOf(), basis })).status).toBe(400)
  }
})

test("同じ元の記録の計上は、同時に届いても一つだけ残し、受注は明細ごとに受ける", async () => {
  const { save, list, scheduleOf, orderLine } = await setup()
  const basis = await orderLine()
  const schedules = [scheduleOf({ basis }), scheduleOf({ basis })]
  const results = await Promise.all(schedules.map((schedule) => save(schedule)))
  expect(results.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(results.find((result) => result.status === 409)).toMatchObject(basisTaken)
  expect(await save(scheduleOf({ basis }))).toMatchObject(basisTaken)
  expect(await save(scheduleOf({ basis: { ...basis, line_number: 2 } }))).toMatchObject({
    status: 200,
  })
  expect(await list(`basis_id=${basis.id}`)).toHaveLength(2)

  for (let count = 0; count < 2; count++) {
    expect(await save(scheduleOf())).toMatchObject({ status: 200 })
  }
})

test("受注の明細と、それを引き受けた案件の両方には計上せず、同時に届いても一つだけ残す", async () => {
  const { save, scheduleOf, allocated } = await setup()

  // 明細の計上が先にあれば、後で引き受けた案件の計上を断る。
  const first = await allocated()
  expect(await save(scheduleOf({ basis: first.line }))).toMatchObject({ status: 200 })
  expect(await save(scheduleOf({ basis: await first.takeOver() }))).toMatchObject(saleTaken)

  // 案件の計上が先にあれば、明細の計上を断る。同じ明細を分けて引き受けた案件どうしと、ほかの明細は断らない。
  const second = await allocated()
  const project = await second.takeOver()
  expect(await save(scheduleOf({ basis: project }))).toMatchObject({ status: 200 })
  expect(await save(scheduleOf({ basis: second.line }))).toMatchObject(saleTaken)
  expect(await save(scheduleOf({ basis: await second.takeOver() }))).toMatchObject({ status: 200 })
  expect(await save(scheduleOf({ basis: { ...second.line, line_number: 2 } }))).toMatchObject({
    status: 200,
  })

  const third = await allocated()
  const results = await Promise.all(
    [third.line, await third.takeOver()].map((basis) => save(scheduleOf({ basis }))),
  )
  expect(results.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(results.find((result) => result.status === 409)).toMatchObject(saleTaken)
})

test("明細で始めた計上を手放せば、案件ごとに分け直せる", async () => {
  const { save, scheduleOf, allocated } = await setup()
  const { line, takeOver } = await allocated()
  const project = await takeOver()
  const schedule = scheduleOf({ basis: line })
  expect(await save(schedule)).toMatchObject({ status: 200 })
  expect(await save(scheduleOf({ basis: project }))).toMatchObject(saleTaken)

  const released = { ...schedule, ...revising, total_minor: 0, lines: [] }
  expect(await save({ ...released, expected_revision: 1 })).toMatchObject({ revision: 2 })
  expect(await save(scheduleOf({ basis: project }))).toMatchObject({ status: 200 })
  // 手放した計上も、もう一方が売上を持つ間は戻せない。
  const back = { ...schedule, ...revising, expected_revision: 2 }
  expect(await save(back)).toMatchObject(saleTaken)
  expect(await save(scheduleOf({ basis: line }))).toMatchObject(basisTaken)
})

test("計上し、間違いは予定に戻して直し、受注が取り消された後も減らす額を記録できる", async () => {
  const { save, list, scheduleOf, order } = await setup()
  const { basis, cancel } = await order()
  const schedule = scheduleOf({ basis: { ...basis, line_number: 1 } })
  expect(await save(schedule)).toMatchObject({ status: 200 })
  await cancel()

  const [april, may] = [schedule.lines[0]!, schedule.lines[1]!]
  const closed = { ...schedule, ...recording, lines: [{ ...april, ...recorded }, may] }
  const as = "marker" as const
  expect(await save({ ...closed, expected_revision: 1 }, { as })).toMatchObject({ revision: 2 })
  expect(await list(`id=${schedule.id}`, { as })).toMatchObject([
    {
      recorded_minor: 300000,
      unscheduled_minor: 200000,
      lines: [{ month: "2027-04", status: "recorded", recorded_on: "2027-04-30" }, {}],
    },
  ])
  for (const [extra, error] of [
    [
      { ...revising, lines: [{ ...april, ...recorded, amount_minor: 1 }, may] },
      "revenue_schedule_recorded_month_fixed",
    ],
    [{ ...revising, lines: schedule.lines }, "revenue_schedule_recorded_month_fixed"],
    [{ ...revising, lines: [may] }, "revenue_schedule_recorded_month_fixed"],
    [{ ...revising, total_minor: 799999 }, "revenue_schedule_total_exceeded"],
    [{ ...revising, basis: null }, "revenue_schedule_origin_fixed"],
    [{ ...recording, total_minor: 2000000 }, "invalid_revenue_schedule_transition"],
  ] as const) {
    expect(await save({ ...closed, expected_revision: 2, ...extra })).toMatchObject({
      status: 409,
      error,
    })
  }

  const reopened = { ...schedule, change: { type: "reopened" as const }, reason: "Wrong amount" }
  expect(await save({ ...reopened, expected_revision: 2 }, { as })).toMatchObject({ revision: 3 })
  // 一度に計上し、取り消された分は、計上した月に触れずに後の月で減らす。
  const whole = [{ ...april, amount_minor: 1000000 }]
  expect(
    await save({ ...schedule, ...revising, expected_revision: 3, lines: whole }),
  ).toMatchObject({ revision: 4 })
  const done = [{ ...whole[0]!, ...recorded }]
  expect(
    await save({ ...schedule, ...recording, expected_revision: 4, lines: done }),
  ).toMatchObject({ revision: 5 })
  const refund = revenueLineOf("2027-05", { amount_minor: -400000 })
  expect(
    await save({
      ...schedule,
      ...revising,
      expected_revision: 5,
      total_minor: 600000,
      lines: [...done, refund],
    }),
  ).toMatchObject({ revision: 6 })
  expect(await list(`id=${schedule.id}`)).toMatchObject([
    { recorded_minor: 1000000, unscheduled_minor: 0, total_minor: 600000 },
  ])
  expect(await list(`id=${schedule.id}&history=true`)).toMatchObject([
    { revision: 6 },
    { revision: 5, change: { type: "recorded" }, reason: "Closed the month" },
    { revision: 4 },
    { revision: 3, change: { type: "reopened" }, recorded_minor: 0 },
    { revision: 2 },
    { revision: 1 },
  ])
})

test("計上した日は、会社の今日より後にできない", async () => {
  const { save, scheduleOf } = await setup()
  const schedule = scheduleOf({
    lines: [revenueLineOf("2027-05", { ...recorded, recorded_on: "2027-05-01" })],
  })
  // 日本の5月1日は、UTCの4月30日15時に始まる。
  expect(await save(schedule, { now: "2027-04-30T14:59:59Z" })).toMatchObject({
    status: 409,
    error: "revenue_schedule_recorded_in_future",
  })
  expect(await save(schedule, { now: "2027-04-30T15:00:00Z" })).toMatchObject({ status: 200 })
})

test("相手の名前は、予定を立てるときと替えるときだけ最新かを確かめる", async () => {
  const { call, save, scheduleOf, party, subjectOf } = await setup()
  for (const extra of [{ revision: 2 }, { name: "Other" }, { id: crypto.randomUUID() }]) {
    const counterparty = { id: party.id, revision: 1, name: party.name, ...extra }
    expect(await save(scheduleOf({ counterparty }))).toMatchObject({
      status: 409,
      error: "revenue_schedule_counterparty_outdated",
    })
  }
  const schedule = scheduleOf()
  expect(await save(schedule)).toMatchObject({ status: 200 })
  const renamed = {
    ...(await subjectOf(party)),
    expected_revision: 1,
    name: "Example Group",
    status: "inactive",
  }
  expect((await call("external/counterparties", renamed)).status).toBe(200)
  // 名前が変わり、取引を止めた相手にも、残りの売上を直せる。
  const next = { ...schedule, ...revising, expected_revision: 1, total_minor: 800000 }
  expect(await save(next)).toMatchObject({ revision: 2 })
  const latest = { id: party.id, revision: 2, name: "Example Group" }
  expect(
    await save({ ...next, expected_revision: 2, counterparty: { ...latest, name: "Other" } }),
  ).toMatchObject({ status: 409, error: "revenue_schedule_counterparty_outdated" })
  expect(await save({ ...next, expected_revision: 2, counterparty: latest })).toMatchObject({
    revision: 3,
  })
})

test("再送は保存済みの版を返し、重なった訂正は一つだけ残し、形の誤りは400で断る", async () => {
  const { call, save, list, scheduleOf } = await setup()
  const schedule = scheduleOf()
  const key = crypto.randomUUID()
  for (let count = 0; count < 2; count++) {
    expect(await save(schedule, { key })).toEqual({ status: 200, id: schedule.id, revision: 1 })
  }
  expect(await save({ ...schedule, total_minor: 800001 }, { key })).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })

  const edits = await Promise.all(
    [900000, 950000].map((total_minor) =>
      save({ ...schedule, ...revising, expected_revision: 1, total_minor }),
    ),
  )
  expect(edits.map((edit) => edit.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(edits.find((edit) => edit.status === 409)).toMatchObject({
    error: "revenue_schedule_revision_conflict",
  })
  expect(await list(`id=${schedule.id}&history=true`)).toHaveLength(2)

  for (const extra of [
    { lines: [revenueLineOf("2027-04"), revenueLineOf("2027-04")] },
    { lines: [revenueLineOf("2027-05", recorded)] },
    { lines: [revenueLineOf("2027-04", { amount_minor: -1 })] },
    { lines: [revenueLineOf("2027-04", { amount_minor: 0.5 })] },
    { reason: " " },
    { status: "planned" },
  ]) {
    expect((await call(root, { ...scheduleOf(), ...extra })).status).toBe(400)
  }
  expect((await call(root, scheduleOf(), { key: "not-a-uuid" })).status).toBe(400)
  for (const query of [
    "?from=2027",
    "?from=2027-05&to=2027-04",
    "?history=true",
    "/totals",
    "/totals?from=2027-04",
    "/totals?from=2027-05&to=2027-04",
  ]) {
    expect((await call(root + query)).status).toBe(400)
  }
})

test("月ごとの合計は、予定と計上済みを分け、通貨と税の扱いの違う額を足さない", async () => {
  const { call, save, scheduleOf } = await setup()
  await save(scheduleOf({ lines: [revenueLineOf("2027-04", recorded), revenueLineOf("2027-05")] }))
  await save(scheduleOf({ lines: [revenueLineOf("2027-04", { amount_minor: 5 })] }))
  await save(scheduleOf({ currency: "USD", lines: [revenueLineOf("2027-04")] }))
  const totals = async (query: string) => (await call(`${root}/totals?${query}`)).json()
  const april = { month: "2027-04", price_basis: "exclusive" }
  expect(await totals("from=2027-04&to=2027-04")).toEqual({
    data: [
      { ...april, currency: "JPY", planned_minor: 5, recorded_minor: 300000 },
      { ...april, currency: "USD", planned_minor: 300000, recorded_minor: 0 },
    ],
  })
  expect(await totals(`from=2027-04&to=2027-04&counterparty_id=${crypto.randomUUID()}`)).toEqual({
    data: [],
  })

  const huge = Number.MAX_SAFE_INTEGER
  await save(
    scheduleOf({ total_minor: huge, lines: [revenueLineOf("2027-04", { amount_minor: huge })] }),
  )
  const response = await call(`${root}/totals?from=2027-04&to=2027-04`)
  expect(response.status).toBe(422)
  expect(await response.json()).toMatchObject({ error: "revenue_amount_out_of_range" })
})

test("長い取引の1200か月を一つの記録に置き、月で引ける", async () => {
  const { save, list, scheduleOf } = await setup()
  const lines = Array.from({ length: 1200 }, (_, index) =>
    revenueLineOf(`${2027 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`, {
      amount_minor: 1000,
    }),
  )
  const schedule = scheduleOf({ total_minor: 1200000, lines })
  expect(await save(schedule)).toMatchObject({ status: 200 })
  expect(await list("from=2127-01")).toEqual([])
  const [found] = await list("from=2126-12&status=planned")
  expect(found).toMatchObject({ id: schedule.id, unscheduled_minor: 0 })
  expect(found!.lines).toHaveLength(1200)
})

test("監査には識別子と版だけを残し、残せなければ計上も合計も返さない", async () => {
  const { db, call, save, list, scheduleOf } = await setup()
  const schedule = scheduleOf({ total_minor: 7654321, reason: "Secret grounds" })
  const totals = `${root}/totals?from=2027-04&to=2027-05`
  expect(await save(schedule)).toMatchObject({ status: 200 })
  expect(await list("search=website")).toHaveLength(1)
  expect((await call(totals)).status).toBe(200)
  const events = (
    await db
      .prepare(
        "SELECT action, action || coalesce(target_id,'') || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'revenue_schedule.%' ORDER BY rowid",
      )
      .all<{ action: string; detail: string }>()
  ).results
  expect(events.map((event) => event.action)).toEqual([
    "revenue_schedule.record.saved",
    "revenue_schedule.records.read",
    "revenue_schedule.records.read",
  ])
  expect(events.at(-1)!.detail).toContain(schedule.id)
  expect(events.map((event) => event.detail).join()).not.toMatch(/7654321|website|secret|example/i)

  await db
    .prepare(
      "CREATE TRIGGER block_revenue_audit BEFORE INSERT ON system_audit_events WHEN NEW.action LIKE 'revenue_schedule.%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  for (const path of [root, totals]) {
    const response = await call(path)
    expect(response.status).toBe(503)
    expect(await response.text()).not.toMatch(/7654321|website|300000/i)
  }
  expect((await save(scheduleOf())).status).not.toBe(200)
  expect(
    await db.prepare("SELECT count(*) AS count FROM revenue_schedule_revisions").first("count"),
  ).toBe(1)
})

test("売上の計上が指す取引先と案件は消さない", async () => {
  const { remove, save, scheduleOf, project, party } = await setup()
  const basis = await project()
  expect(await save(scheduleOf({ basis }))).toMatchObject({ status: 200 })
  expect(await remove(`work/projects/${basis.id}?kind=project`)).toMatchObject({
    status: 409,
    error: "client_project_referenced",
  })
  expect(await remove(`external/counterparties/${party.id}?`)).toMatchObject({
    status: 409,
    error: "counterparty_referenced",
  })
})

test("案件の担当者だけに、案件から作った売上の計上の版を返す", async () => {
  const { project, save, list, scheduleOf } = await setup()
  const basis = await project({ member_employee_ids: [] })
  const record = scheduleOf({ basis })
  expect(await save(record)).toMatchObject({ status: 200 })
  expect(await list(`basis_id=${basis.id}`)).toHaveLength(1)
  expect(await list(`basis_id=${basis.id}`, { as: "marker" })).toEqual([])
  expect(await list(`id=${record.id}&history=true`, { as: "marker" })).toEqual([])
})

test("全社の月次売上だけを帳簿と比べ、片側の権限不足や通貨・税の混在を一致としない", async () => {
  const { call, grant, save, scheduleOf } = await setup()
  const base = root + "/totals?from=2027-04&to=2027-04&reconcile=journal"
  const enabled = features + ",journal"
  expect((await call(base, undefined, { enabled })).status).toBe(403)
  await grant("journal:read").run()
  expect((await call(base)).status).toBe(403)
  expect(
    (await call(base + "&counterparty_id=" + crypto.randomUUID(), undefined, { enabled })).status,
  ).toBe(400)
  expect(
    (await call(base.replace("to=2027-04", "to=2027-05"), undefined, { enabled })).status,
  ).toBe(400)
  const check = async () => (await call(base, undefined, { enabled })).json()
  expect(await check()).toMatchObject({
    reconciliation: { status: "matched", recorded_minor: 0, journal_minor: 0 },
  })
  await save(scheduleOf({ lines: [revenueLineOf("2027-04", recorded)] }))
  expect(await check()).toMatchObject({
    reconciliation: { status: "difference", difference_minor: -300000 },
  })
  await save(scheduleOf({ currency: "USD", lines: [revenueLineOf("2027-04", recorded)] }))
  expect(await check()).toMatchObject({
    reconciliation: { status: "not_comparable", difference_minor: null },
  })
})

test("売上の集計から仕訳の照会までに計上が追加されたら再照会を求める", async () => {
  const { call, grant, save, scheduleOf } = await setup()
  await grant("journal:read").run()
  const base = root + "/totals?from=2027-04&to=2027-04&reconcile=journal"
  const check = () => call(base, undefined, { enabled: features + ",journal" })
  const read = vi.spyOn(ReadMonthlyIncome.prototype, "execute").mockImplementationOnce(async () => {
    const saved = await save(scheduleOf({ lines: [revenueLineOf("2027-04", recorded)] }))
    expect(saved.status).toBe(200)
    return 0
  })
  try {
    expect((await check()).status).toBe(409)
  } finally {
    read.mockRestore()
  }
  expect(await (await check()).json()).toMatchObject({
    reconciliation: { status: "difference", difference_minor: -300000 },
  })
})

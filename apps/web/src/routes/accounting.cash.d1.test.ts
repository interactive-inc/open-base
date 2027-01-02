import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { calendarDate } from "@open-base/core/lib/utils"
import { grantPermissions } from "@tests/grant-permissions"

type Json = Record<string, unknown>
type Api = Awaited<ReturnType<typeof setup>>

const root = "accounting/cash"

/** 口座と支払依頼と請求を読める人、口座だけを読める人、権限の無い人を用意する。日付は会社の今日から数える。 */
async function setup() {
  const api = await employedApiFixture("/", "cash,counterparty,tax,invoice,payment-request", [
    "cash:read",
    "cash:write",
    "invoice:read",
    "payment_request:read",
  ])
  const only = api.fixture.people[2]!
  const none = api.fixture.people[3]!
  await grantPermissions(api.db, only.accountId, ["cash:read", "cash:write"])
  const call = async (path: string, body?: Json, as = api.person, key?: string) => {
    const response = await api.call(`${root}/${path}`, body, key, undefined, undefined, as)
    const text = await response.text()
    return {
      status: response.status,
      text,
      data: response.status === 200 && !body ? (JSON.parse(text) as { data: never }).data : [],
    }
  }
  const today = calendarDate(api.fixture.at.toISOString(), "Asia/Tokyo")
  /** 今日から数えた日。負は前の日。 */
  const on = (days: number) => {
    const date = new Date(`${today}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() + days)
    return date.toISOString().slice(0, 10)
  }
  return { ...api, only, none, call, on }
}

const accountOf = (extra: Json = {}): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Main account",
  kind: "ordinary",
  bank: { name: "Example Bank", branch_name: null },
  number_last4: "1234",
  currency: "JPY",
  status: "active",
  reason: "Opened",
  ...extra,
})

const balanceOf = (
  account_id: string,
  balance_on: string,
  amount_minor: number,
  extra: Json = {},
) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  account_id,
  balance_on,
  amount_minor,
  verification: { evidence: "website", checked_on: balance_on },
  status: "recorded",
  reason: "Checked",
  ...extra,
})

const movementOf = (
  account_id: string,
  moved_on: string,
  amount_minor: number,
  extra: Json = {},
) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  account_id,
  moved_on,
  amount_minor,
  description: "Example movement",
  payment_request_id: null,
  status: "recorded",
  reason: "Moved",
  ...extra,
})

async function save(api: Api, path: string, body: Json) {
  const response = await api.call(path, body)
  expect(response, response.text).toMatchObject({ status: 200 })
}

async function code(api: Api, path: string, body: Json) {
  const response = await api.call(path, body)
  expect(response.status).toBe(409)
  return response.text
}

/** 承認した支払依頼の版を置く。承認の手続きは支払依頼の試験が確かめる。 */
async function approve(api: Api, due_on: string, amount_minor: number, extra: Json = {}) {
  const id = crypto.randomUUID()
  await api.db
    .prepare(
      `INSERT INTO payment_request_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
       VALUES(?,1,?,?,?,'2020-05-01T00:00:00.000Z',?)`,
    )
    .bind(
      id,
      api.person.accountId,
      crypto.randomUUID(),
      crypto.randomUUID(),
      JSON.stringify({
        id,
        expected_revision: 0,
        status: "approved",
        currency: "JPY",
        amount_minor,
        due_on,
        ...extra,
      }),
    )
    .run()
  return id
}

test("口座、残高、入出金を記録し、訂正し、取り消す。同じ日の残高と、先の日の記録は断る", async () => {
  const api = await setup()
  const { on } = api
  const account = accountOf()
  const key = crypto.randomUUID()
  expect(await api.call("accounts", account, api.person, key)).toMatchObject({ status: 200 })
  expect(await api.call("accounts", account, api.person, key)).toMatchObject({ status: 200 })
  expect((await api.call("accounts", accountOf({ number_last4: "1234567" }))).status).toBe(400)
  expect((await api.call("accounts", accountOf({ kind: "cash" }))).status).toBe(400)
  expect(
    await code(api, "accounts", { ...account, expected_revision: 1, currency: "USD" }),
  ).toContain("invalid_cash_account_transition")

  const balance = balanceOf(account.id, on(-15), 1000)
  await save(api, "balances", balance)
  expect(await code(api, "balances", balanceOf(account.id, on(-15), 2000))).toContain(
    "cash_balance_duplicate",
  )
  expect(await code(api, "balances", balanceOf(account.id, on(1), 1))).toContain(
    "cash_balance_checked_in_future",
  )
  expect(
    (
      await api.call(
        "balances",
        balanceOf(account.id, on(-13), 1, {
          verification: { evidence: "website", checked_on: on(-14) },
        }),
      )
    ).status,
  ).toBe(400)
  const corrected = { ...balance, expected_revision: 1, amount_minor: -500, reason: "Overdraft" }
  await save(api, "balances", corrected)
  const voided = { ...corrected, expected_revision: 2, status: "voided", reason: "Wrong account" }
  expect(await code(api, "balances", { ...voided, amount_minor: 1 })).toContain(
    "invalid_cash_balance_transition",
  )
  await save(api, "balances", voided)
  await save(api, "balances", balanceOf(account.id, on(-15), 2000))

  const movement = movementOf(account.id, on(-14), 300)
  await save(api, "movements", movement)
  expect(await code(api, "movements", movementOf(account.id, on(1), 1))).toContain(
    "cash_movement_in_future",
  )
  expect((await api.call("movements", movementOf(account.id, on(-14), 0))).status).toBe(400)
  await save(api, "movements", {
    ...movement,
    expected_revision: 1,
    status: "voided",
    reason: "Twice",
  })

  await save(api, "accounts", { ...account, expected_revision: 1, status: "closed" })
  expect(await code(api, "balances", balanceOf(account.id, on(-5), 1))).toContain(
    "cash_account_unavailable",
  )
  expect(await code(api, "movements", movementOf(account.id, on(-5), 1))).toContain(
    "cash_account_unavailable",
  )
  expect((await api.call(`balances?id=${balance.id}&history=true`)).data).toHaveLength(3)
  expect((await api.call(`movements?account_id=${account.id}&status=recorded`)).data).toEqual([])
  expect((await api.call("accounts", undefined, api.none)).status).toBe(403)
  expect((await api.call(`forecast?until=${on(46)}`, undefined, api.none)).status).toBe(403)
})

test("隣り合う残高の差を入出金と比べ、書き漏れの額を返す", async () => {
  const api = await setup()
  const { on } = api
  const account = accountOf()
  await save(api, "accounts", account)
  for (const [day, amount] of [
    [on(-46), 1000],
    [on(-15), 1500],
    [on(-5), 1200],
  ] as const) {
    await save(api, "balances", balanceOf(account.id, day, amount))
  }
  // 前の残高の日の入出金は前の残高に含まれ、後の残高の日の入出金は差に含まれる。
  await save(api, "movements", movementOf(account.id, on(-46), 9999))
  await save(api, "movements", movementOf(account.id, on(-15), 500))
  await save(api, "movements", movementOf(account.id, on(-14), -100))
  const read = await api.call(
    `reconciliations?account_id=${account.id}&from=${on(-75)}&to=${on(15)}`,
  )
  expect(read.data).toMatchObject([
    { movements: 1, movements_minor: 500, difference_minor: 0, status: "matched" },
    { movements: 1, movements_minor: -100, difference_minor: -200, status: "review" },
  ])
})

test("支払依頼の出金は承認した額を超えず、依頼を読めない人は依頼を指せない", async () => {
  const api = await setup()
  const { on } = api
  const account = accountOf()
  const dollars = accountOf({ currency: "USD" })
  await save(api, "accounts", account)
  await save(api, "accounts", dollars)
  const request = await approve(api, on(15), 1000)
  const pay = (amount: number, extra: Json = {}) =>
    movementOf(account.id, on(-5), amount, { payment_request_id: request, ...extra })
  const first = pay(-600)
  await save(api, "movements", first)
  expect(await code(api, "movements", pay(-401))).toContain("cash_movement_exceeds_payment_request")
  expect(await code(api, "movements", pay(-1, { account_id: dollars.id }))).toContain(
    "cash_movement_payment_request_unavailable",
  )
  expect(
    await code(api, "movements", pay(-1, { payment_request_id: crypto.randomUUID() })),
  ).toContain("cash_movement_payment_request_unavailable")
  expect((await api.call("movements", pay(1))).status).toBe(400)
  const refused = await api.call("movements", pay(-1), api.only)
  expect(refused.status).toBe(403)
  expect(refused.text).toContain("payment_request_reference_forbidden")
  // 自分の前の版は数えないので、額を直せる。依頼を読めない人も、誤りは取り消せる。
  await save(api, "movements", { ...first, expected_revision: 1, amount_minor: -1000 })
  expect(
    await api.call(
      "movements",
      { ...first, expected_revision: 2, amount_minor: -1000, status: "voided" },
      api.only,
    ),
  ).toMatchObject({ status: 200 })
  await save(api, "movements", pay(-1000))
})

test("見通しは最後の残高から期日ごとに計算し、読めない事実と数えていないものを必ず返す", async () => {
  const api = await setup()
  const { on } = api
  const account = accountOf()
  const unknown = accountOf({ name: "No balance" })
  const dollars = accountOf({ name: "Dollars", currency: "USD" })
  for (const item of [account, unknown, dollars]) {
    await save(api, "accounts", item)
  }
  expect((await api.call(`forecast?until=${on(46)}`)).data).toMatchObject({
    opening_minor: null,
    oldest_balance_on: null,
    lowest: null,
    shortfall_on: null,
    days: [{ on: on(0), closing_minor: null }],
  })
  await save(api, "balances", balanceOf(account.id, on(-15), 1000))
  await save(api, "movements", movementOf(account.id, on(-15), 7777))
  await save(api, "movements", movementOf(account.id, on(-14), 200))
  // 記録を始める前が期日の依頼は、払ったかを知る方法が無いので数えない。
  await approve(api, on(-45), 50_000)
  await approve(api, on(-5), 100)
  await approve(api, on(25), 9_000, { currency: "USD" })
  const split = await approve(api, on(5), 900, {
    installments: [
      { due_on: on(5), amount_minor: 300 },
      { due_on: on(35), amount_minor: 600 },
    ],
  })
  await save(api, "movements", movementOf(account.id, on(-3), -350, { payment_request_id: split }))
  const forecast = (await api.call(`forecast?until=${on(46)}`)).data
  expect(forecast).toMatchObject({
    as_of: on(0),
    currency: "JPY",
    oldest_balance_on: on(-15),
    opening_minor: 850,
    days: [
      { on: on(0), inflow_minor: 0, outflow_minor: 100, closing_minor: 750 },
      { on: on(35), inflow_minor: 0, outflow_minor: 550, closing_minor: 200 },
    ],
    lowest: { on: on(35), amount_minor: 200 },
    shortfall_on: null,
    overdue: { payables_counted_today: { count: 1, amount_minor: 100 } },
    sources: {
      invoices: "counted",
      payment_requests: "counted",
      payables_due_from: on(-15),
    },
    not_counted: {
      accounts_without_balance: [unknown.id],
      accounts_in_other_currency: [dollars.id],
    },
  })
  expect((await api.call(`forecast?until=${on(46)}`, undefined, api.only)).data).toMatchObject({
    opening_minor: 850,
    days: [{ on: on(0), closing_minor: 850 }],
    sources: { invoices: "not_readable", payment_requests: "not_readable" },
  })
  expect((await api.call(`forecast?until=${on(-1)}`)).status).toBe(400)

  const audit = await api.db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action = 'cash_balance.records.read'",
    )
    .all<{ metadata_json: string }>()
  expect(audit.results.length).toBeGreaterThan(0)
  expect(JSON.stringify(audit.results)).not.toContain("amount_minor")
})

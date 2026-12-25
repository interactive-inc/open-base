import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RevenueScheduleEntity } from "@open-base/core/accounting/revenue/domain/entities/revenue-schedule.entity"
import { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"
import { RevenueScheduleRepository } from "@open-base/core/accounting/revenue/infrastructure/repositories/revenue-schedule.repository"
import { IsCounterpartyReferencedByRevenueSchedules } from "@open-base/core/accounting/revenue/interface/queries/is-counterparty-referenced-by-revenue-schedules"
import { IsProjectReferencedByRevenueSchedules } from "@open-base/core/accounting/revenue/interface/queries/is-project-referenced-by-revenue-schedules"
import { ReadRevenueTotals } from "@open-base/core/accounting/revenue/interface/queries/read-revenue-totals"
import {
  recorded,
  revenueLineOf,
  revenueScheduleOf,
} from "@open-base/core/accounting/revenue/test/revenue-schedule.test-support"

type Fields = ReturnType<typeof revenueScheduleOf>

type Basis = NonNullable<Fields["basis"]>

const page = { history: false, offset: 0, limit: 50 }

const scheduleOf = (fields: Fields) =>
  new RevenueScheduleEntity({ version: new RevenueScheduleChangeValue(fields) })

/**
 * 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が、`disclosed` には監査に残した記録の
 * 並びが順に入る。
 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []
  const disclosed: { target: string; records: { id: string; revision: number }[] }[] = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: db.batch.bind(db),
    }),
    {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-30T00:00:00.000Z"),
      disclose: async (target, records) => {
        disclosed.push({ target, records: [...records] })
      },
      audit: () => [],
    },
  )

  const schedules = new RevenueScheduleRepository(context)

  /** 月の変え方を確かめずに、版を一つ保存する。 */
  const save = async (extra: Partial<Fields> = {}, sameSales: readonly Basis[] = []) => {
    const schedule = revenueScheduleOf(extra)
    expect(
      await schedules.save(scheduleOf(schedule), crypto.randomUUID(), sameSales),
    ).toMatchObject({ id: schedule.id })
    return schedule
  }

  return { db, issued, disclosed, context, schedules, save }
}

test("相手、元の記録、月と状態、名前の一部で絞り、計上済みと割り振っていない額を付ける", async () => {
  const { schedules, save } = await setup()
  const order = { type: "order" as const, id: crypto.randomUUID(), line_number: 1 }
  const website = await save({
    basis: order,
    lines: [revenueLineOf("2027-04", recorded), revenueLineOf("2027-06")],
  })
  const second = await save({ basis: { ...order, line_number: 2 }, lines: [] })
  const support = await save({
    name: "Support",
    counterparty: { id: crypto.randomUUID(), revision: 1, name: "Sample Trading" },
    lines: [revenueLineOf("2027-05")],
  })
  await save({
    ...support,
    expected_revision: 1,
    change: { type: "revised" },
    lines: [revenueLineOf("2027-07")],
  })

  const listOf = (query: Partial<Parameters<typeof schedules.list>[0]>) =>
    schedules.list({ ...page, ...query })
  const idsOf = async (query: Partial<Parameters<typeof schedules.list>[0]>) =>
    (await listOf(query)).map((schedule) => schedule.id).toSorted()
  expect(await idsOf({})).toEqual([website.id, second.id, support.id].toSorted())
  expect(await idsOf({ counterparty_id: support.counterparty.id })).toEqual([support.id])
  // 受注で絞ると、どの明細の計上も返す。
  expect(await idsOf({ basis_id: order.id })).toEqual([website.id, second.id].toSorted())
  expect(await idsOf({ basis_id: crypto.randomUUID() })).toEqual([])
  expect(await idsOf({ search: "WEBSITE" })).toHaveLength(2)
  expect(await idsOf({ search: "trading" })).toEqual([support.id])

  // 月の範囲は両端を含み、状態と同じ月に当てる。直す前の版の月は数えない。
  expect(await idsOf({ from: "2027-04", to: "2027-04" })).toEqual([website.id])
  expect(await idsOf({ from: "2027-05", to: "2027-05" })).toEqual([])
  expect(await idsOf({ from: "2027-06" })).toEqual([website.id, support.id].toSorted())
  expect(await idsOf({ to: "2027-03" })).toEqual([])
  expect(await idsOf({ status: "recorded" })).toEqual([website.id])
  expect(await idsOf({ status: "recorded", from: "2027-05" })).toEqual([])
  expect(await idsOf({ status: "planned", to: "2027-06" })).toEqual([website.id])

  expect(await listOf({ id: website.id })).toMatchObject([
    { recorded_minor: 300000, unscheduled_minor: 400000 },
  ])
  expect(await listOf({ id: support.id, history: true })).toMatchObject([
    { revision: 2, lines: [{ month: "2027-07" }] },
    { revision: 1, lines: [{ month: "2027-05" }] },
  ])
})

test("同じ元の記録の計上は一つだけで、受注は明細ごとに、元の記録の無い計上はいくつでも置ける", async () => {
  const { schedules, save } = await setup()
  const line = { type: "order" as const, id: crypto.randomUUID(), line_number: 1 }
  const project = { type: "project" as const, id: line.id }
  const contract = { type: "contract" as const, id: crypto.randomUUID() }
  const first = await save({ basis: line })
  await save({ ...first, expected_revision: 1, change: { type: "revised" } })
  await save({ basis: { ...line, line_number: 2 } })
  await save()
  await save()

  const isTaken = (basis: Fields["basis"]) =>
    schedules.isBasisTaken(scheduleOf(revenueScheduleOf({ basis })))
  expect(await isTaken(null)).toBe(false)
  expect(await isTaken(line)).toBe(true)
  expect(await isTaken({ ...line, line_number: 3 })).toBe(false)
  // 種類の違う記録は、識別子が同じでも別の元の記録とみなす。
  expect(await isTaken(project)).toBe(false)
  await save({ basis: project })
  await save({ basis: contract })

  // 確かめた後に同時に届いた登録は、索引が断る。
  for (const basis of [line, project, contract]) {
    expect(
      await schedules.save(scheduleOf(revenueScheduleOf({ basis })), crypto.randomUUID(), []),
    ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
  }
})

test("同じ売上をほかの計上が持てば、確かめるときも保存と同時にも断り、総額を0にした計上は数えない", async () => {
  const { schedules, save } = await setup()
  const line = { type: "order" as const, id: crypto.randomUUID(), line_number: 1 }
  const [project, other] = [
    { type: "project" as const, id: crypto.randomUUID() },
    { type: "project" as const, id: crypto.randomUUID() },
  ]
  // 同じ明細を分けて引き受けた案件どうしは、断らない。
  const first = await save({ basis: project }, [line])
  const second = await save({ basis: other }, [line])
  const refused = scheduleOf(revenueScheduleOf({ basis: line }))
  const saveRefused = () => schedules.save(refused, crypto.randomUUID(), [project, other])
  const unavailable = { constructor: ConflictError, code: "reference_unavailable" }
  expect(await schedules.isRevenueHeld([])).toBe(false)
  expect(await schedules.isRevenueHeld([line])).toBe(false)
  expect(await schedules.isRevenueHeld([project, other])).toBe(true)
  expect(await saveRefused()).toMatchObject(unavailable)

  const released = {
    expected_revision: 1,
    change: { type: "revised" as const },
    total_minor: 0,
    lines: [],
  }
  await save({ ...first, ...released })
  expect(await saveRefused()).toMatchObject(unavailable)
  await save({ ...second, ...released })
  expect(await schedules.isRevenueHeld([project, other])).toBe(false)
  expect(await schedules.list({ ...page, id: refused.id })).toEqual([])
  expect(await saveRefused()).toMatchObject({ id: refused.id, revision: 1 })
})

test("取引先と案件からの参照を、消す前に答える", async () => {
  const { context, save } = await setup()
  const basis = { type: "project" as const, id: crypto.randomUUID() }
  const schedule = await save({ basis })
  const order = { type: "order" as const, id: crypto.randomUUID(), line_number: 1 }
  await save({ basis: order })

  const isCounterpartyReferenced = (counterpartyId: string) =>
    new IsCounterpartyReferencedByRevenueSchedules(context).execute({ counterpartyId })
  const isProjectReferenced = (projectId: string) =>
    new IsProjectReferencedByRevenueSchedules(context).execute({ projectId })
  expect(await isCounterpartyReferenced(schedule.counterparty.id)).toBe(true)
  expect(await isCounterpartyReferenced(crypto.randomUUID())).toBe(false)
  expect(await isProjectReferenced(basis.id)).toBe(true)
  expect(await isProjectReferenced(order.id)).toBe(false)
})

test("最新の版だけを、月、通貨、税抜か税込かに分けて合計し、数えた記録の識別子と版を監査に残す", async () => {
  const { context, disclosed, save } = await setup()
  const website = await save({
    lines: [
      revenueLineOf("2027-03", recorded),
      revenueLineOf("2027-04", recorded),
      revenueLineOf("2027-05", { amount_minor: -100 }),
    ],
  })
  const support = await save({ lines: [revenueLineOf("2027-04"), revenueLineOf("2027-06")] })
  await save({
    ...support,
    expected_revision: 1,
    change: { type: "revised" },
    lines: [revenueLineOf("2027-04", { amount_minor: 7 }), revenueLineOf("2027-05")],
  })
  const abroad = await save({ currency: "USD", lines: [revenueLineOf("2027-04")] })
  const taxed = await save({ price_basis: "inclusive", lines: [revenueLineOf("2027-04")] })
  const outside = await save({ lines: [revenueLineOf("2027-02"), revenueLineOf("2027-07")] })

  const totals = (extra: { counterpartyId?: string } = {}) =>
    new ReadRevenueTotals(context).execute({ from: "2027-04", to: "2027-06", ...extra })
  const row = (month: string, planned_minor: number, recorded_minor: number, extra = {}) => ({
    month,
    currency: "JPY",
    price_basis: "exclusive",
    planned_minor,
    recorded_minor,
    ...extra,
  })
  expect(await totals()).toEqual([
    row("2027-04", 7, 300000),
    row("2027-04", 300000, 0, { price_basis: "inclusive" }),
    row("2027-04", 300000, 0, { currency: "USD" }),
    row("2027-05", 299900, 0),
  ])
  const counted = disclosed.flatMap((entry) => entry.records)
  expect(disclosed.map((entry) => entry.target)).toEqual(["revenue_schedule"])
  expect(counted).toHaveLength(4)
  expect(counted).toEqual(
    expect.arrayContaining([
      { id: website.id, revision: 1 },
      { id: support.id, revision: 2 },
      { id: abroad.id, revision: 1 },
      { id: taxed.id, revision: 1 },
    ]),
  )

  expect(await totals({ counterpartyId: website.counterparty.id })).toEqual([
    row("2027-04", 0, 300000),
    row("2027-05", -100, 0),
  ])
  disclosed.length = 0
  expect(await totals({ counterpartyId: outside.counterparty.id })).toEqual([])
  expect(disclosed).toEqual([])
})

test("合計が安全な整数に収まらなければ、丸めた額を返さずに断る", async () => {
  const { context, save } = await setup()
  const total_minor = Number.MAX_SAFE_INTEGER
  await save({ total_minor, lines: [revenueLineOf("2027-04", { amount_minor: total_minor })] })
  const range = { from: "2027-04", to: "2027-04" }
  expect(await new ReadRevenueTotals(context).execute(range)).toMatchObject([
    { planned_minor: total_minor },
  ])
  await save({ lines: [revenueLineOf("2027-04", { amount_minor: 1 })] })
  expect(await new ReadRevenueTotals(context).execute(range)).toMatchObject({
    constructor: UnprocessableError,
    code: "revenue_amount_out_of_range",
  })
})

test("取引先と元の記録の計上は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, schedules, save } = await setup()
  const basis = { type: "project" as const, id: crypto.randomUUID() }
  const schedule = await save({ basis })
  const counterpartyId = schedule.counterparty.id

  const plansOf = async (run: () => Promise<unknown>) => {
    issued.length = 0
    await run()
    expect(issued.length).toBeGreaterThan(0)
    const plans = await Promise.all(
      issued.map(async (query) => {
        const explained = await db
          .prepare(`EXPLAIN QUERY PLAN ${query}`)
          .bind(...Array.from({ length: query.split("?").length - 1 }, () => "[]"))
          .all<{ detail: string }>()
        return explained.results.map((step) => step.detail).join("\n")
      }),
    )
    for (const plan of plans) {
      expect(plan).not.toMatch(/SCAN (current|first|revenue_schedule_revisions)/)
    }
    return plans
  }

  for (const run of [
    () => schedules.list({ ...page, counterparty_id: counterpartyId, from: "2027-04" }),
    () => new IsCounterpartyReferencedByRevenueSchedules(context).execute({ counterpartyId }),
    () =>
      new ReadRevenueTotals(context).execute({ from: "2027-04", to: "2027-04", counterpartyId }),
  ]) {
    for (const plan of await plansOf(run)) {
      expect(plan).toContain("USING INDEX revenue_schedule_counterparty")
    }
  }
  for (const run of [
    () => schedules.list({ ...page, basis_id: basis.id, status: "planned" }),
    () => schedules.isBasisTaken(scheduleOf(schedule)),
    () => schedules.isRevenueHeld([basis]),
    () => new IsProjectReferencedByRevenueSchedules(context).execute({ projectId: basis.id }),
  ]) {
    for (const plan of await plansOf(run)) {
      expect(plan).toMatch(/USING (COVERING )?INDEX revenue_schedule_basis_once/)
    }
  }
})

import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { CompanyCalendarEntity } from "@open-base/core/company/calendar/domain/entities/company-calendar.entity"
import { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"
import { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"
import { ReadBusinessDays } from "@open-base/core/company/calendar/interface/queries/read-business-days"

const page = { history: false, offset: 0, limit: 50 }

/** 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []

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
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )
  const calendars = new CompanyCalendarRepository(context)

  /** 規則を確かめずに、版を一つ保存する。 */
  const save = (extra: Partial<ConstructorParameters<typeof CompanyCalendarChangeValue>[0]>) =>
    calendars.save(
      new CompanyCalendarEntity({
        version: new CompanyCalendarChangeValue({
          id: crypto.randomUUID(),
          expected_revision: 0,
          year: 2027,
          closed_weekdays: [0, 6],
          days: [],
          ...extra,
        }),
      }),
      crypto.randomUUID(),
    )

  const businessDays = (from: string, to: string) =>
    new ReadBusinessDays(context).execute({ from, to })

  return { db, issued, calendars, save, businessDays }
}

test("暦を年の順に、最新の版だけ返し、一つの暦の履歴は新しい順に返す", async () => {
  const { calendars, save } = await setup()
  const id = crypto.randomUUID()
  await save({ year: 2028 })
  await save({ id, year: 2027 })
  await save({ id, year: 2027, expected_revision: 1, closed_weekdays: [0] })
  await save({ year: 2026 })
  expect(
    (await calendars.list(page)).map((calendar) => [calendar.year, calendar.revision]),
  ).toEqual([
    [2026, 1],
    [2027, 2],
    [2028, 1],
  ])
  expect((await calendars.list({ ...page, offset: 1, limit: 1 }))[0]?.year).toBe(2027)
  expect(await calendars.list({ ...page, id, history: true })).toMatchObject([
    { revision: 2, closed_weekdays: [0] },
    { revision: 1, closed_weekdays: [0, 6] },
  ])
})

test("営業日は、年をまたいで、それぞれの年の最新の暦から返し、暦の無い年が入れば断る", async () => {
  const { save, businessDays } = await setup()
  const id = crypto.randomUUID()
  await save({ year: 2026, days: [{ date: "2026-12-31", kind: "closed", name: "Year end" }] })
  await save({ id, year: 2027 })
  await save({
    id,
    year: 2027,
    expected_revision: 1,
    days: [
      { date: "2027-01-01", kind: "closed", name: "New year holiday" },
      { date: "2027-01-02", kind: "open", name: "Stock check" },
    ],
  })
  // 2026年12月28日は月曜、2027年1月2日は土曜。
  expect(await businessDays("2026-12-28", "2027-01-04")).toEqual([
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2027-01-02",
    "2027-01-04",
  ])

  for (const [from, to] of [
    ["2025-12-31", "2026-01-05"],
    ["2027-12-31", "2028-01-01"],
    ["2030-01-01", "2030-01-31"],
  ] as const) {
    expect(await businessDays(from, to)).toMatchObject({ code: "calendar_not_found" })
  }
  // 間の年だけが無いときも、両端の年の日だけを返さない。
  await save({ year: 2029 })
  expect(await businessDays("2027-12-31", "2029-01-01")).toMatchObject({
    code: "calendar_not_found",
  })
})

test("一つの年に二つ目の暦は入らず、直しと、消した後の登録は通る", async () => {
  const { db, calendars, save } = await setup()
  const id = crypto.randomUUID()
  await save({ id })
  expect(await calendars.isYearTaken(id, 2027)).toBe(false)
  expect(await calendars.isYearTaken(crypto.randomUUID(), 2027)).toBe(true)
  expect(await calendars.isYearTaken(crypto.randomUUID(), 2028)).toBe(false)
  expect(await save({})).toMatchObject({ code: "catalog_write_conflict" })
  expect(await save({ id, expected_revision: 1 })).toEqual({ id, revision: 2 })
  await expect(
    db.prepare("UPDATE company_calendar_revisions SET recorded_at='rewritten'").run(),
  ).rejects.toThrow(/catalog_revision_immutable/)

  expect(await calendars.delete(new RevisionToDelete({ id, expected_revision: 2 }))).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(await save({})).toMatchObject({ revision: 1 })
})

test("年から暦を引くときは、全件を読まずに索引で引く", async () => {
  const { db, issued, calendars, save, businessDays } = await setup()
  await save({})
  issued.length = 0
  await calendars.isYearTaken(crypto.randomUUID(), 2027)
  await businessDays("2027-01-01", "2027-01-31")
  expect(issued).toHaveLength(2)
  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => 2027))
      .all<{ detail: string }>()
    const details = plan.results.map((row) => row.detail).join("\n")
    expect(details).toContain("USING INDEX company_calendar_year")
    expect(details).not.toMatch(/SCAN (company_calendar_revisions|opened|latest)/)
  }
})

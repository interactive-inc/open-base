import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const path = "company/calendars"

const calendarOf = (extra: Readonly<Record<string, unknown>> = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  year: 2027,
  closed_weekdays: [0, 6],
  days: [{ date: "2027-01-01", kind: "closed", name: "New year holiday" }],
  ...extra,
})

async function setup(permissions: string[] = ["org:manage"]) {
  const api = await employedApiFixture("/", "none", permissions)
  const read = async (response: Response) => ({
    status: response.status,
    ...((await response.json()) as Record<string, unknown>),
  })
  return {
    ...api,
    /** 会社のロールを何も持たない、在籍している別の人。 */
    colleague: api.fixture.people[0]!,
    save: async (record: unknown, key?: string) => read(await api.call(path, record, key)),
    get: async (query = "", asPerson = api.person, now?: string) =>
      read(await api.call(path + query, undefined, undefined, undefined, undefined, asPerson, now)),
  }
}

test("組織を管理する人だけが暦を足して直し、在籍する人は権限なしに読む", async () => {
  const { db, grant, colleague, save, get } = await setup([])
  const calendar = calendarOf()
  expect(await save(calendar)).toMatchObject({ status: 403, error: "permission_required" })
  await grant("org:manage").run()

  const key = crypto.randomUUID()
  for (let sent = 0; sent < 2; sent++) {
    expect(await save(calendar, key)).toEqual({ status: 200, id: calendar.id, revision: 1 })
  }
  expect(await save({ ...calendar, closed_weekdays: [0] }, key)).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })
  expect(await save({ ...calendar, expected_revision: 1, year: 2028, days: [] })).toMatchObject({
    status: 409,
    error: "calendar_year_fixed",
  })

  // 同じ版を同時に直した二つは、片方だけが残る。
  const amended = { ...calendar, expected_revision: 1, days: [] }
  const attempts = await Promise.all([save(amended), save({ ...amended, closed_weekdays: [0] })])
  expect(attempts.map((attempt) => attempt.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(attempts.find((attempt) => attempt.status === 409)).toMatchObject({
    error: "calendar_revision_conflict",
  })

  expect(await save(calendarOf({ year: 2026, days: [] }))).toMatchObject({ status: 200 })
  expect(await get("", colleague)).toMatchObject({
    status: 200,
    data: [
      { year: 2026, revision: 1 },
      { year: 2027, revision: 2, days: [] },
    ],
    next_offset: null,
  })
  expect(await get("?limit=1", colleague)).toMatchObject({
    data: [{ year: 2026 }],
    next_offset: 1,
  })
  expect(await get(`?id=${calendar.id}&history=true`, colleague)).toMatchObject({
    data: [
      { revision: 2, days: [] },
      { revision: 1, days: calendar.days },
    ],
  })
  expect(
    await db
      .prepare("SELECT count(*) AS events FROM system_audit_events WHERE target_id=?")
      .bind(calendar.id)
      .first("events"),
  ).toBe(0)
})

test("同じ年の暦は、同時に登録しても一つだけが残る", async () => {
  const { save, get } = await setup()
  const attempts = await Promise.all([save(calendarOf()), save(calendarOf())])
  expect(attempts.map((attempt) => attempt.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(attempts.find((attempt) => attempt.status === 409)).toMatchObject({
    error: "calendar_year_taken",
  })
  expect(await get()).toMatchObject({ data: [{ year: 2027 }] })
})

test("形の崩れた暦と、冪等キーの無い書き込みを断る", async () => {
  const { call, save } = await setup()
  const [day] = calendarOf().days
  for (const extra of [
    { closed_weekdays: [6, 6] },
    { days: [day, { ...day, kind: "open" }] },
    { days: [{ ...day, date: "2028-01-01" }] },
  ]) {
    expect(await save(calendarOf(extra))).toMatchObject({ status: 400 })
  }
  expect((await call(path, calendarOf(), "")).status).toBe(400)
})

test("営業日を期間で返し、暦の無い年が入れば断る", async () => {
  const { colleague, save, get } = await setup()
  await save(calendarOf())
  const businessDays = (from: string, to: string) =>
    get(`/business-days?from=${from}&to=${to}`, colleague)
  // 2027年1月1日は金曜。
  expect(await businessDays("2027-01-01", "2027-01-06")).toEqual({
    status: 200,
    data: ["2027-01-04", "2027-01-05", "2027-01-06"],
  })
  expect(await businessDays("2026-12-31", "2027-01-06")).toMatchObject({
    status: 404,
    error: "calendar_not_found",
  })
  expect(
    (
      await save(
        calendarOf({
          year: 2026,
          days: [{ date: "2026-12-31", kind: "closed", name: "Last day" }],
        }),
      )
    ).status,
  ).toBe(200)
  expect(await businessDays("2026-12-30", "2027-01-04")).toEqual({
    status: 200,
    data: ["2026-12-30", "2027-01-04"],
  })
  expect(await businessDays("2027-01-06", "2027-01-05")).toMatchObject({ status: 400 })
  expect(await businessDays("2027-02-29", "2027-03-01")).toMatchObject({ status: 400 })
})

test("暦を全ての版ごと消し、同じ年を登録し直せる", async () => {
  const { call, colleague, save, get } = await setup()
  const calendar = calendarOf()
  await save(calendar)
  await save({ ...calendar, expected_revision: 1, days: [] })
  const target = `${path}/${calendar.id}`
  expect(await deleteRecord(call, target, 2, colleague)).toMatchObject({
    status: 403,
    error: "permission_required",
  })
  expect(await deleteRecord(call, target, 1)).toMatchObject({
    status: 409,
    error: "calendar_revision_conflict",
  })
  expect(await deleteRecord(call, target, 2)).toMatchObject({
    status: 200,
    body: { id: calendar.id, deleted_revisions: 2 },
  })
  expect(await deleteRecord(call, target, 2)).toMatchObject({
    status: 404,
    error: "calendar_not_found",
  })
  expect(await get()).toMatchObject({ data: [] })
  expect(await save(calendarOf())).toMatchObject({ status: 200, revision: 1 })
})

test("退職した人は暦を読めない", async () => {
  const { db, fixture, colleague, get } = await setup()
  const found = await new RevisionFixture({ database: db }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employment"],
    employmentEmployeeIds: [colleague.employeeId],
  })
  const employment = found.ok ? found.resources[0]! : expect.fail()
  const dayAfter = (days: number) => new Date(fixture.at.getTime() + days * 86400000).toISOString()
  await fixture.write([
    {
      ...employment,
      revision: employment.revision + 1,
      effectiveTo: CalendarDateValue.restore(dayAfter(10).slice(0, 10)),
    },
  ])
  expect(await get("", colleague)).toMatchObject({ status: 200 })
  expect(await get("", colleague, dayAfter(20))).toMatchObject({ status: 401 })
})

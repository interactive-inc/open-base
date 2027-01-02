import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

const readers = ["shift:read", "shift:read:all", "schedule:read", "schedule:read:all"]
// 組み立ての従業員は試験を動かす日に入社するので、それより後の月を使う。
const totals = "attendance/totals?from=2099-01&to=2099-01"

/** 2人が勤怠を記録できる会社。1人目が全員を読み、2人目が読まれる。 */
async function company(permissions: string[]) {
  const context = await employedApiFixture(
    "/",
    "shift,schedule",
    [...permissions, "shift:write", "schedule:write"],
    0,
  )
  const other = context.fixture.people[1]!
  await context.db
    .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
    .bind(crypto.randomUUID(), other.accountId, context.role)
    .run()
  /** 2人目として、指定の時刻に記録する。 */
  const record = async (path: string, body: { id: string }, now: string) => {
    const response = await context.call(
      path,
      { expected_revision: 0, reason: "記録", ...body },
      undefined,
      undefined,
      undefined,
      other,
      now,
    )
    expect(response.status, await response.clone().text()).toBe(200)
    return body.id
  }
  const work = async (starts_at: string, ends_at: string) => {
    const id = crypto.randomUUID()
    await record("attendance/shifts", { id, action: "clock_in" } as { id: string }, starts_at)
    return record(
      "attendance/shifts",
      { id, action: "clock_out", expected_revision: 1 } as { id: string },
      ends_at,
    )
  }
  /** 承認を通した後の版を、台帳へ直接足す。 */
  const settle = (table: "shift" | "schedule", id: string, status: string) =>
    context.db
      .prepare(
        `INSERT INTO ${table}_catalog_revisions
        SELECT record_id, revision+1, actor_account_id, request_id, ?1, recorded_at,
          json_set(snapshot_json,'$.expected_revision',revision,'$.status',?2)
        FROM ${table}_catalog_revisions WHERE record_id=?3 ORDER BY revision DESC LIMIT 1`,
      )
      .bind(crypto.randomUUID(), status, id)
      .run()
  return { ...context, other, record, work, settle }
}

test("全員の勤務実績と勤務予定は、全員を読む権限がある人だけが読み、本人の一覧は変わらない", async () => {
  const { call, grant, other, record, work } = await company(["shift:read", "schedule:read"])
  const shift = await work("2099-01-06T00:00:00.000Z", "2099-01-06T01:00:00.000Z")
  const later = await work("2099-01-08T00:00:00.000Z", "2099-01-08T01:00:00.000Z")
  const overtime = await record(
    "attendance/schedules",
    {
      id: crypto.randomUUID(),
      action: "overtime",
      starts_at: "2099-01-06T09:00:00.000Z",
      ends_at: "2099-01-06T10:00:00.000Z",
    } as { id: string },
    "2099-01-06T01:00:00.000Z",
  )
  const read = async (path: string) => {
    const response = await call(path)
    const body: { data: { id: string; employee_id: string }[] } = await response.json()
    return body.data.map(({ id }) => id)
  }
  for (const path of ["attendance/shifts", "attendance/schedules"]) {
    expect((await call(`${path}?everyone=true`)).status).toBe(403)
    expect((await call(`${path}?everyone=true&employee_id=${other.employeeId}`)).status).toBe(403)
  }
  expect((await call(totals)).status).toBe(403)

  await grant("shift:read:all").run()
  expect((await call("attendance/schedules?everyone=true")).status).toBe(403)
  // 合計には残業の申請も載るので、勤務だけを読める人には返さない。
  expect((await call(totals)).status).toBe(403)

  await grant("schedule:read:all").run()
  expect(await read("attendance/shifts?everyone=true")).toHaveLength(2)
  expect(await read("attendance/shifts?everyone=true&to=2099-01-06")).toEqual([shift])
  expect(await read("attendance/shifts?everyone=true&from=2099-01-07&to=2099-01-08")).toEqual([
    later,
  ])
  expect(await read(`attendance/schedules?everyone=true&employee_id=${other.employeeId}`)).toEqual([
    overtime,
  ])
  expect(await read(`attendance/shifts?everyone=true&employee_id=${crypto.randomUUID()}`)).toEqual(
    [],
  )

  for (const path of ["attendance/shifts", "attendance/schedules"]) {
    expect(await read(path)).toEqual([])
    expect(await read(`${path}?everyone=false`)).toEqual([])
    for (const filter of [`employee_id=${other.employeeId}`, "from=2099-01-01", "to=2099-01-31"]) {
      expect((await call(`${path}?${filter}`)).status, filter).toBe(400)
    }
    expect((await call(`${path}?everyone=true&from=2099-02-01&to=2099-01-01`)).status).toBe(400)
  }
  // 全員を読めても、ほかの人の記録は変えられない。
  const change = { id: shift, action: "void", expected_revision: 2, reason: "取消" }
  expect((await call("attendance/shifts", change)).status).toBe(409)
})

test("合計は、同じ日の勤務をまとめて8時間を超えた分を数え、取り消した勤務を数えない", async () => {
  const { call, other, record, work, settle } = await company(readers)
  // 6日は5時間と4時間半の2回で、1日では9時間半になる。
  await work("2099-01-06T00:00:00.000Z", "2099-01-06T05:00:00.000Z")
  await work("2099-01-06T06:00:00.000Z", "2099-01-06T10:30:00.000Z")
  const closed = await work("2099-01-07T00:00:00.000Z", "2099-01-07T08:00:00.000Z")
  await settle("shift", closed, "closed")
  const voided = await work("2099-01-08T00:00:00.000Z", "2099-01-08T09:00:00.000Z")
  await settle("shift", voided, "void")
  // 10日は退勤していない。
  await record(
    "attendance/shifts",
    { id: crypto.randomUUID(), action: "clock_in" } as { id: string },
    "2099-01-10T00:00:00.000Z",
  )
  const extra = (day: string, hours: string) =>
    record(
      "attendance/schedules",
      {
        id: crypto.randomUUID(),
        action: "overtime",
        starts_at: `2099-01-${day}T09:00:00.000Z`,
        ends_at: `2099-01-${day}T${hours}:00.000Z`,
      } as { id: string },
      "2099-01-06T01:00:00.000Z",
    )
  await settle("schedule", await extra("06", "10:30"), "approved")
  await settle("schedule", await extra("09", "10:00"), "cancelled")
  await extra("07", "10:00")

  const read = async (path: string, now: string) => {
    const response = await call(path, undefined, undefined, undefined, undefined, undefined, now)
    expect(response.status, await response.clone().text()).toBe(200)
    return response.json()
  }
  const id = `${other.employeeId}:2099-01`
  const row = {
    id,
    employee_id: other.employeeId,
    employee_code: null,
    employee_name: "Member 1",
    organization_unit_name: null,
    month: "2099-01",
    days: 2,
    worked_ms: 17.5 * 3600000,
    health_complete: false,
    health_excess_ms: null,
    health_over_80h: null,
    health_recorded: { worked_ms: 17.5 * 3600000 },
    health_closed: { worked_ms: 8 * 3600000 },
    over_ms: 1.5 * 3600000,
    // 6日の2回はどちらも締めていないが、日で数える。
    unclosed_count: 1,
    missing_count: 0,
    overtime_approved_ms: 1.5 * 3600000,
    overtime_waiting_count: 1,
  }
  expect(await read(totals, "2099-01-10T03:00:00.000Z")).toMatchObject({
    data: [row],
    next_cursor: null,
  })
  // 退勤しないまま次の日になると、打刻の漏れになる。
  expect(await read(totals, "2099-01-11T03:00:00.000Z")).toMatchObject({
    data: [{ ...row, missing_count: 1 }],
    next_cursor: null,
  })
  expect(await read(`${totals}&limit=1`, "2099-01-10T03:00:00.000Z")).toMatchObject({
    data: [row],
    next_offset: 1,
    next_cursor: null,
  })
  expect(
    await read(`${totals}&employee_id=${crypto.randomUUID()}`, "2099-01-10T03:00:00.000Z"),
  ).toMatchObject({ data: [], next_cursor: null })
  expect(
    await read("attendance/totals?from=2098-02&to=2098-12", "2099-01-10T03:00:00.000Z"),
  ).toMatchObject({ data: [], next_cursor: null })
  for (const range of [
    "from=2099-01",
    "from=2099-02&to=2099-01",
    "from=2098-01&to=2099-01",
    "from=2099-13&to=2099-13",
  ]) {
    expect((await call(`attendance/totals?${range}`)).status, range).toBe(400)
  }
  expect((await call(totals, undefined, undefined, "shift")).status).toBe(404)
})

test("予定だけで無打刻の日を残し、先頭の月を取り消しても続きが欠けない", async () => {
  const { call, record, other } = await company(readers)
  const url = "attendance/totals?from=2099-01&to=2099-02"
  const now = "2099-02-03T00:00:00.000Z"
  const read = async (suffix = "") => {
    const response = await call(
      url + suffix,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      now,
    )
    expect(response.status, await response.clone().text()).toBe(200)
    return response.json()
  }
  const plan = {
    id: crypto.randomUUID(),
    action: "plan",
    starts_at: "2099-01-07T00:00:00.000Z",
    ends_at: "2099-01-07T08:00:00.000Z",
  }
  const overtime = {
    id: crypto.randomUUID(),
    action: "overtime",
    starts_at: "2099-02-01T09:00:00.000Z",
    ends_at: "2099-02-01T10:00:00.000Z",
  }
  const route = "attendance/schedules"
  await record(route, plan, "2099-01-06T00:00:00.000Z")
  await record(route, overtime, "2099-01-06T00:00:00.000Z")
  const cursor = encodeURIComponent(`${other.employeeId}:2099-02`)
  expect(await read("&limit=1")).toMatchObject({
    data: [{ month: "2099-02", overtime_waiting_count: 1 }],
    next_cursor: decodeURIComponent(cursor),
    next_offset: 1,
  })
  expect((await call(url + "&offset=1&cursor=" + cursor)).status).toBe(400)
  const next = await read("&limit=1&cursor=" + cursor)
  expect(next).toMatchObject({
    data: [
      {
        month: "2099-01",
        missing_dates: ["2099-01-07"],
        missing_count: 1,
        health_complete: false,
        health_over_80h: null,
        health_excess_ms: null,
        health_issues: ["no_shifts", "missing_schedule_punch"],
        schedules: [{ id: plan.id, revision: 1 }],
      },
    ],
    next_cursor: null,
  })
  const cancel = { ...overtime, expected_revision: 1, action: "cancel" }
  await record(route, cancel, "2099-01-07T00:00:00.000Z")
  expect(await read("&limit=1&cursor=" + cursor)).toEqual(next)
  expect(await read()).toEqual(next)
})

test("通常制の週超過を月初に識別し、休暇の全期間照合は許可されたときだけ行う", async () => {
  const { call, work, grant, other } = await company([...readers, "leave:read", "leave:write"])
  const url = "attendance/totals?from=2099-08&to=2099-08&week_start=1&statutory_holiday=0"
  const now = "2099-08-12T00:00:00.000Z"
  const enabled = "shift,schedule,leave"
  const monday = Date.parse("2099-07-27")
  for (let i = 0; i < 6; i++) {
    const start = monday + i * 86400000
    await work(new Date(start).toISOString(), new Date(start + 28800000).toISOString())
  }
  const plan = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    reason: "Plan",
    action: "plan",
    starts_at: "2099-08-10T00:00:00.000Z",
    ends_at: "2099-08-10T08:00:00.000Z",
  }
  const notice = {
    ...plan,
    id: crypto.randomUUID(),
    reason: "Private",
    category: "special",
    action: "notify",
  }
  const save = async (route: string, body: object, at: string) => {
    const response = await call(route, body, undefined, enabled, undefined, other, at)
    expect(response.status, await response.clone().text()).toBe(200)
  }
  await save("attendance/schedules", plan, "2099-08-01T00:00:00.000Z")
  await save("attendance/leave", notice, "2099-08-01T00:00:00.000Z")
  const read = (suffix: string, features = enabled) =>
    call(url + suffix, undefined, undefined, features, undefined, undefined, now)
  const agreements = "&include_agreement=true"
  expect((await read(agreements, enabled + ",regulation")).status).toBe(403)
  await grant("regulation:read").run()
  expect((await read(agreements)).status).toBe(403)
  expect(await (await read(agreements, enabled + ",regulation")).json()).toMatchObject({
    data: [
      {
        agreement_coverage: expect.arrayContaining([
          {
            business_date: "2099-08-10",
            status: "review",
            next: "check_effective_dates",
            candidates: [],
          },
        ]),
      },
    ],
  })
  const include = "&include_leave=true"
  expect((await read(include)).status).toBe(403)
  await grant("org:manage").run()
  expect((await read(include, "shift,schedule")).status).toBe(403)
  expect(await (await read(include)).json()).toMatchObject({
    data: [
      {
        missing_count: 1,
        leave_coverage: [],
        overtime_approved_ms: 0,
        standard_week: { weekly_excess_ms: 28800000, daily_excess_ms: 0, holiday_ms: 0 },
      },
    ],
  })
  await save(
    "attendance/leave",
    { ...notice, expected_revision: 1, action: "take", reference: "report" },
    now,
  )
  expect(await (await read("")).json()).toMatchObject({
    data: [{ missing_count: 1, leave_coverage: null }],
  })
  const result = await (await read(include)).json()
  expect(result).toMatchObject({
    data: [
      {
        missing_count: 0,
        leave_coverage: [{ schedule_id: plan.id, leaves: [{ id: notice.id, revision: 2 }] }],
      },
    ],
  })
  expect(JSON.stringify(result)).not.toContain("Private")
  expect((await call(totals + "&week_start=1")).status).toBe(400)
})

test("八十時間を超えたら締め前から警告し、締め後も無打刻があれば確定扱いにしない", async () => {
  const { work, settle, record, call } = await company(readers)
  const now = "2099-02-01T03:00:00.000Z"
  const read = async () => {
    const result = await call(totals, undefined, undefined, undefined, undefined, undefined, now)
    expect(result.status, await result.clone().text()).toBe(200)
    return result.json()
  }
  const hour = 3600000
  const excess = ((264 * 7 - 31 * 40) * hour) / 7
  let last = ""
  for (let day = 1; day <= 22; day++) {
    const date = "2099-01-" + String(day).padStart(2, "0")
    last = await work(date + "T00:00:00.000Z", date + "T12:00:00.000Z")
    if (day < 22) {
      await settle("shift", last, "closed")
    }
  }
  expect(await read()).toMatchObject({
    data: [
      {
        health_complete: false,
        health_over_80h: true,
        health_excess_ms: null,
        health_closed: { worked_ms: 252 * hour, health_over_80h: false },
        health_recorded: { worked_ms: 264 * hour, health_over_80h: true, health_excess_ms: excess },
        health_issues: ["unclosed"],
      },
    ],
  })
  await settle("shift", last, "closed")
  expect(await read()).toMatchObject({
    data: [
      {
        health_complete: true,
        health_over_80h: true,
        health_excess_ms: excess,
        health_issues: [],
      },
    ],
  })
  await record(
    "attendance/schedules",
    {
      id: crypto.randomUUID(),
      action: "plan",
      starts_at: "2099-01-24T00:00:00.000Z",
      ends_at: "2099-01-24T08:00:00.000Z",
    } as { id: string },
    "2099-01-23T00:00:00.000Z",
  )
  expect(await read()).toMatchObject({
    data: [
      {
        health_complete: false,
        health_over_80h: true,
        health_excess_ms: null,
        health_closed: { health_over_80h: true, health_excess_ms: excess },
        health_issues: ["missing_schedule_punch"],
      },
    ],
  })
})

import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

const interval = { starts_at: "2025-01-01T15:00:00.000Z", ends_at: "2025-01-01T23:00:00.000Z" }
const correction = {
  ...interval,
  breaks: [{ start: "2025-01-01T17:00:00.000Z", end: "2025-01-01T17:30:00.000Z" }],
}
const path = "attendance/shifts"
const procedure = "attendance_review@1"

test("二重出勤と時刻の持ち込みを拒否し、他人の打刻は履歴にも表示しない", async () => {
  const { call, db, role, fixture } = await employedApiFixture(
    "/",
    "shift,schedule,leave",
    ["shift:read", "shift:write"],
    0,
  )
  const punch = {
    id: crypto.randomUUID(),
    action: "clock_in",
    reason: "Start",
    expected_revision: 0,
  }
  expect((await call(path, punch, undefined, "none")).status).toBe(404)
  expect((await call(path, { ...punch, starts_at: interval.starts_at })).status).toBe(400)
  const candidates = [punch, { ...punch, id: crypto.randomUUID() }]
  const results = await Promise.all(candidates.map((item) => call(path, item, item.id)))
  expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409])
  const current = candidates[results.findIndex((r) => r.status === 200)]!
  expect((await call(path, current, current.id)).status).toBe(200)
  const other = fixture.people[1]!
  await db
    .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
    .bind(crypto.randomUUID(), other.accountId, role)
    .run()
  const history = path + "?id=" + current.id + "&history=true"
  expect(
    await (await call(history, undefined, undefined, undefined, undefined, other)).json(),
  ).toMatchObject({ data: [] })
  const out = { ...current, expected_revision: 1, action: "clock_out" }
  expect((await call(path, out, undefined, undefined, undefined, other)).status).toBe(409)
  expect((await call(path, { ...out, action: "break_end" })).status).toBe(409)
  expect((await call(path, out)).status).toBe(409)
  const later = new Date(fixture.at.getTime() + 12345).toISOString()
  expect((await call(path, out, undefined, undefined, undefined, undefined, later)).status).toBe(
    200,
  )
  expect(await (await call(history)).json()).toMatchObject({
    data: [{ status: "recorded", worked_ms: 12345 }, { status: "working" }],
  })
})

test("打刻漏れは承認前に勤務時間を確定せず、訂正後に旧版の承認を使えない", async () => {
  const { call, fixture } = await employedApiFixture(
    "/",
    "shift,schedule,leave",
    ["shift:read", "shift:write", "schedule:read", "schedule:write"],
    0,
  )
  const { submit, approve } = await prepareReview(fixture, call, "attendance_review")
  const request = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "correct",
    correction,
    reason: "Missing punch",
  }
  expect((await call(path, request)).status).toBe(200)
  const get = async (route: string, id: string) => {
    const result: { data: { approval_payload: Record<string, unknown> }[] } = await (
      await call(route + "?id=" + id)
    ).json()
    return result.data[0]!
  }
  const pending = await get(path, request.id)
  expect(pending).toMatchObject({ status: "missing", worked_ms: null })
  const decision = await submit(pending.approval_payload)
  const apply = {
    id: request.id,
    action: "apply",
    application_number: decision.id,
    expected_revision: 1,
    reason: "Approved",
  }
  expect((await call(path, apply)).status).toBe(503)
  const save = (body: unknown, key = crypto.randomUUID()) =>
    call(path, body, key, undefined, procedure)
  expect((await save(apply)).status).toBe(409)
  await approve(decision, 1)
  await approve(decision, 2)
  const key = crypto.randomUUID()
  expect((await save(apply, key)).status).toBe(200)
  expect((await save(apply, key)).status).toBe(200)
  expect(await get(path, request.id)).toMatchObject({ status: "closed", worked_ms: 27000000 })
  expect(
    (await save({ ...request, expected_revision: 2, correction: { ...correction, breaks: [] } }))
      .status,
  ).toBe(200)
  expect((await save({ ...apply, expected_revision: 3 })).status).toBe(409)
  expect(
    (await save({ id: request.id, expected_revision: 3, action: "withdraw", reason: "Mistake" }))
      .status,
  ).toBe(200)
  expect(await get(path, request.id)).toMatchObject({
    status: "closed",
    worked_ms: 27000000,
    pending: null,
  })
  const schedules = "attendance/schedules"
  const extra = {
    ...interval,
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "overtime",
    reason: "Extra",
  }
  expect((await call(schedules, extra)).status).toBe(200)
  expect(
    (
      await call(
        schedules,
        { ...apply, id: extra.id, ...interval },
        undefined,
        undefined,
        procedure,
      )
    ).status,
  ).toBe(409)
  const extraDecision = await submit((await get(schedules, extra.id)).approval_payload)
  await approve(extraDecision, 1)
  await approve(extraDecision, 2)
  expect(
    (
      await call(
        schedules,
        { ...apply, id: extra.id, ...interval, application_number: extraDecision.id },
        undefined,
        undefined,
        procedure,
      )
    ).status,
  ).toBe(200)
  expect(await get(schedules, extra.id)).toMatchObject({ status: "approved" })
  expect(await get(path, request.id)).toMatchObject({ status: "closed", worked_ms: 27000000 })
})

test("休憩の多い訂正も、本文の長さで断らず、承認を受けて反映する", async () => {
  const { call, fixture } = await employedApiFixture(
    "/",
    "shift,schedule,leave",
    ["shift:read", "shift:write"],
    0,
  )
  const { submit, approve } = await prepareReview(fixture, call, "attendance_review")
  const at = (second: number) =>
    new Date(Date.parse(interval.starts_at) + second * 1000).toISOString()
  const breaks = Array.from({ length: 200 }, (_, index) => ({
    start: at(index * 60 + 30),
    end: at(index * 60 + 60),
  }))
  const request = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "correct",
    correction: { ...interval, breaks },
    reason: "Missing punch",
  }
  expect((await call(path, request)).status).toBe(200)
  const read = async () => {
    const result: { data: { approval_payload: { attendance_record: string } }[] } = await (
      await call(path + "?id=" + request.id)
    ).json()
    return result.data[0]!
  }
  const payload = (await read()).approval_payload
  expect(payload.attendance_record.length).toBeGreaterThan(10_000)
  const decision = await submit(payload)
  await approve(decision, 1)
  await approve(decision, 2)
  const apply = {
    id: request.id,
    action: "apply",
    application_number: decision.id,
    expected_revision: 1,
    reason: "Approved",
  }
  expect((await call(path, apply, undefined, undefined, procedure)).status).toBe(200)
  expect(await read()).toMatchObject({ status: "closed", breaks, worked_ms: 22800000 })
})

test("休暇の届出、日程変更、取得と取消を予定と分離する", async () => {
  const { call } = await employedApiFixture("/", "shift,schedule,leave", [
    "leave:read",
    "leave:write",
    "schedule:read",
    "schedule:write",
  ])
  const route = "attendance/leave"
  const future = { starts_at: "2099-03-01T00:00:00.000Z", ends_at: "2099-03-01T01:00:00.000Z" }
  const notice = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    reason: "Personal",
    ...future,
    category: "annual",
    action: "notify",
  }
  const plan = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    reason: "Work",
    ...future,
    action: "plan",
  }
  expect((await call("attendance/schedules", plan)).status).toBe(200)
  expect((await call(route, notice)).status).toBe(200)
  expect((await call(route, { ...notice, id: crypto.randomUUID() })).status).toBe(409)
  expect(
    (await call(route, { ...notice, expected_revision: 1, action: "take", reference: "report" }))
      .status,
  ).toBe(409)
  expect(
    (await call(route, { ...notice, ...interval, expected_revision: 1, action: "reschedule" }))
      .status,
  ).toBe(200)
  const taken = {
    ...notice,
    ...interval,
    expected_revision: 2,
    action: "take",
    reference: "report",
  }
  expect((await call(route, taken)).status).toBe(200)
  expect((await call(route, { ...taken, expected_revision: 3, action: "cancel" })).status).toBe(200)
  expect(await (await call(route + "?id=" + notice.id + "&history=true")).json()).toMatchObject({
    data: [
      { status: "cancelled" },
      { status: "taken" },
      { status: "notified" },
      { status: "notified" },
    ],
  })
})

/** 休暇、時間外の予定、勤務の訂正を、同じ期間で記録する依頼。 */
const recordsOf = (period: Readonly<{ starts_at: string; ends_at: string }>) => {
  const base = { id: crypto.randomUUID(), expected_revision: 0, reason: "Record" }

  return [
    ["attendance/leave", { ...base, ...period, category: "annual", action: "notify" }],
    ["attendance/schedules", { ...base, ...period, action: "overtime" }],
    [path, { ...base, action: "correct", correction: { ...period, breaks: [] } }],
  ] as const
}

const everyAttendance = ["leave", "schedule", "shift"].flatMap((key) => [
  `${key}:read`,
  `${key}:write`,
])

test("日時として読めない値は、休暇、予定、勤務のどれでも400で断る", async () => {
  const { call } = await employedApiFixture("/", "shift,schedule,leave", everyAttendance)
  for (const starts_at of ["abc", "", "2025-13-45T00:00:00.000Z", "2025-01-01T00:00:60.000Z"]) {
    for (const [route, record] of recordsOf({ ...interval, starts_at })) {
      expect((await call(route, record)).status, `${route} ${starts_at}`).toBe(400)
    }
  }
  const unreadable = { ...correction, breaks: [{ ...correction.breaks[0]!, start: "abc" }] }
  const record = { ...recordsOf(interval)[2][1], correction: unreadable }
  expect((await call(path, record)).status).toBe(400)
})

test("勤務日を4桁の年で表せない日時は400で断り、表せる最後の日の休暇は取り消せる", async () => {
  const { call } = await employedApiFixture("/", "shift,schedule,leave", everyAttendance)
  for (const period of [
    { starts_at: "0026-12-24T00:00:00.000Z", ends_at: "0026-12-24T01:00:00.000Z" },
    { starts_at: "9999-12-31T15:00:00.000Z", ends_at: "9999-12-31T16:00:00.000Z" },
  ]) {
    for (const [route, record] of recordsOf(period)) {
      expect((await call(route, record)).status, `${route} ${period.starts_at}`).toBe(400)
    }
  }
  const [route, last] = recordsOf({
    starts_at: "9999-12-30T15:00:00.000Z",
    ends_at: "9999-12-30T16:00:00.000Z",
  })[0]
  expect((await call(route, last)).status).toBe(200)
  expect((await call(route, { ...last, expected_revision: 1, action: "cancel" })).status).toBe(200)
})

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

test("未退勤の訂正中も翌日の打刻を一度だけ保存し、重複を解消してから締める", async () => {
  const { call, fixture } = await employedApiFixture(
    "/",
    "shift,schedule",
    ["shift:read", "shift:write", "schedule:read", "shift:read:all", "schedule:read:all"],
    0,
  )
  const first = crypto.randomUUID()
  const second = crypto.randomUUID()
  const start = "2099-01-31T00:00:00.000Z"
  const next = "2099-02-01T00:00:00.000Z"
  const later = "2099-02-01T02:00:00.000Z"
  const save = async (
    id: string,
    revision: number,
    action: string,
    now: string,
    extra: object = {},
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const response = await call(
      path,
      { id, expected_revision: revision, reason: "Record", action, ...extra },
      key,
      undefined,
      procedure,
      undefined,
      now,
    )
    expect(response.status, await response.clone().text()).toBe(status)
  }
  const get = async (route: string) => {
    const response = await call(route, undefined, undefined, undefined, undefined, undefined, later)
    expect(response.status, await response.clone().text()).toBe(200)
    return response.json()
  }
  const monthly = () => get("attendance/totals?from=2099-01&to=2099-02")
  const correct = {
    correction: { starts_at: start, ends_at: "2099-01-31T08:00:00.000Z", breaks: [] },
  }
  await save(first, 0, "clock_in", start)
  await save(first, 1, "correct", "2099-01-31T23:55:00.000Z", correct)
  await save(second, 0, "clock_in", next, {}, 200, second)
  await save(crypto.randomUUID(), 0, "clock_in", next, {}, 409)
  await save(first, 2, "withdraw", next)
  await save(first, 3, "clock_out", later, {}, 409)
  await save(second, 1, "break_start", "2099-02-01T00:30:00.000Z")
  await save(second, 2, "break_end", "2099-02-01T00:45:00.000Z")
  await save(second, 3, "clock_out", "2099-02-01T01:00:00.000Z")
  await save(second, 4, "close", later)
  await save(first, 3, "correct", later, correct)
  expect(await monthly()).toMatchObject({
    data: [
      {
        month: "2099-02",
        worked_ms: 0,
        overlap_count: 1,
        health_issues: expect.arrayContaining(["held", "pending"]),
        health_over_80h: null,
        health_excess_ms: null,
        health_recorded: null,
        health_closed: null,
        close_waiting_count: 1,
        shifts: [{ held: true }],
      },
      {
        month: "2099-01",
        missing_count: 1,
        correction_waiting_count: 1,
        health_over_80h: null,
        health_complete: false,
        health_issues: expect.arrayContaining(["missing_punch", "pending"]),
      },
    ],
  })
  // 判断時に本人と承認者が再サインインする。
  fixture.at.setTime(Date.parse(later))
  const { submit, approve } = await prepareReview(
    fixture,
    (...args) => {
      args[6] = later
      return call(...args)
    },
    "attendance_review",
  )
  const approval = async (id: string) => {
    const record = (await get(path + "?id=" + id)) as {
      data: { approval_payload: Record<string, unknown> }[]
    }
    const decision = await submit(record.data[0]!.approval_payload)
    await approve(decision, 1)
    await approve(decision, 2)
    return { application_number: decision.id }
  }
  const close = await approval(second)
  await save(second, 5, "apply", later, close, 409)
  await save(first, 4, "apply", later, await approval(first))
  await save(second, 5, "apply", later, close)
  await save(second, 0, "clock_in", later, {}, 200, second)
  expect(await get(path + "?id=" + second + "&history=true")).toMatchObject({
    data: [
      { status: "closed", starts_at: next, worked_ms: 2700000 },
      { status: "recorded" },
      { status: "recorded" },
      { status: "working" },
      { status: "break" },
      { status: "working", starts_at: next },
    ],
  })
  await save(first, 5, "correct", later, {
    correction: { ...correct.correction, ends_at: "2099-02-01T00:01:00.000Z" },
  })
  await save(first, 6, "apply", later, await approval(first), 409)
  expect(await monthly()).toMatchObject({
    data: [
      { worked_ms: 2700000, overlap_count: 0, close_waiting_count: 0 },
      {
        worked_ms: 28800000,
        correction_waiting_count: 1,
        unclosed_count: 0,
        shifts: [{ id: first, revision: 6 }],
      },
    ],
  })
  await save(first, 6, "withdraw", later)
  await save(first, 7, "void", later)
  expect(await monthly()).toMatchObject({ data: [{}, { void_waiting_count: 1 }] })
  await save(first, 8, "apply", later, await approval(first))
  expect(await monthly()).toMatchObject({ data: [{ worked_ms: 2700000, overlap_count: 0 }] })
})

test("開始済み予定の移動や取消は無打刻を消さず、本人と理由、前後の時刻を含む承認に限り反映できる", async () => {
  const { call, fixture, person } = await employedApiFixture(
    "/",
    "shift,schedule,leave",
    ["schedule:read", "schedule:write", "schedule:read:all", "shift:read", "shift:read:all"],
    0,
  )
  const { submit, approve } = await prepareReview(fixture, call, "attendance_review")
  const schedules = "attendance/schedules"
  const plan = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "plan",
    starts_at: "2099-01-05T00:00:00.000Z",
    ends_at: "2099-01-05T08:00:00.000Z",
    reason: "Initial",
  }
  expect((await call(schedules, plan)).status).toBe(200)
  const now = "2099-01-07T00:00:00.000Z"
  const save = (record: unknown, key = crypto.randomUUID()) =>
    call(schedules, record, key, undefined, procedure, person, now)
  const moved = {
    ...plan,
    expected_revision: 1,
    starts_at: "2099-02-05T00:00:00.000Z",
    ends_at: "2099-02-05T08:00:00.000Z",
    reason: "Wrong month",
  }
  const cancel = { ...plan, expected_revision: 1, action: "cancel" }
  for (const change of [moved, cancel]) {
    expect((await save(change)).status).toBe(409)
  }
  const preview = await save({ ...moved, preview_correction: true })
  expect(preview.status).toBe(200)
  const { approval_payload: payload } = (await preview.json()) as {
    approval_payload: { attendance_record: string }
  }
  expect(JSON.parse(payload.attendance_record)).toMatchObject({
    employee_id: person.employeeId,
    revision: 1,
    previous_starts_at: plan.starts_at,
    starts_at: moved.starts_at,
    reason: moved.reason,
  })
  const decision = await submit(payload)
  const confirmed = { ...moved, application_number: decision.id }
  expect((await save(confirmed)).status).toBe(409)
  await approve(decision, 1)
  await approve(decision, 2)
  expect((await save({ ...confirmed, reason: "Changed" })).status).toBe(409)
  expect((await save({ ...cancel, application_number: decision.id })).status).toBe(409)
  const total = await call(
    "attendance/totals?from=2099-01&to=2099-01",
    undefined,
    undefined,
    undefined,
    undefined,
    person,
    now,
  )
  expect(await total.json()).toMatchObject({ data: [{ missing_dates: ["2099-01-05"] }] })
  const key = crypto.randomUUID()
  expect((await save(confirmed, key)).status).toBe(200)
  expect((await save(confirmed, key)).status).toBe(200)
  expect((await save({ ...plan, expected_revision: 2 })).status).toBe(409)
  expect((await save({ ...moved, action: "cancel", expected_revision: 2 })).status).toBe(409)
  expect(
    (await save({ ...moved, expected_revision: 2, starts_at: "2099-02-05T01:00:00.000Z" })).status,
  ).toBe(409)
  expect((await save({ ...plan, id: crypto.randomUUID() })).status).toBe(409)
  const history = await call(schedules + "?id=" + plan.id + "&history=true")
  expect(await history.json()).toMatchObject({
    data: [
      { revision: 2, employee_id: person.employeeId, command: confirmed },
      { revision: 1, command: plan },
    ],
  })
})

test("承認済みの取消は再送しても一度だけで、全員参照権限では他人の予定を訂正できない", async () => {
  const { call, fixture, person, db, role } = await employedApiFixture(
    "/",
    "shift,schedule",
    ["schedule:read", "schedule:write", "schedule:read:all"],
    0,
  )
  const { submit, approve } = await prepareReview(fixture, call, "attendance_review")
  const other = fixture.people[1]!
  await db
    .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
    .bind(crypto.randomUUID(), other.accountId, role)
    .run()
  const schedule = "attendance/schedules"
  const plan = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "plan",
    starts_at: "2099-01-05T00:00:00.000Z",
    ends_at: "2099-01-05T08:00:00.000Z",
    reason: "Initial",
  }
  expect((await call(schedule, plan)).status).toBe(200)
  const save = (record: unknown, as = person, key = crypto.randomUUID()) =>
    call(schedule, record, key, undefined, procedure, as, "2099-01-07T00:00:00.000Z")
  const cancel = { ...plan, expected_revision: 1, action: "cancel", reason: "Incorrect date" }
  const preview = { ...cancel, preview_correction: true }
  expect((await save(preview, other)).status).toBe(409)
  const body = (await (await save(preview)).json()) as { approval_payload: Record<string, unknown> }
  const decision = await submit(body.approval_payload)
  await approve(decision, 1)
  await approve(decision, 2)
  const approved = { ...cancel, application_number: decision.id }
  expect((await save(approved, other)).status).toBe(409)
  const key = crypto.randomUUID()
  expect((await save(approved, person, key)).status).toBe(200)
  expect((await save(approved, person, key)).status).toBe(200)
  expect(
    (
      await save({
        ...plan,
        expected_revision: 2,
        starts_at: "2099-02-05T00:00:00.000Z",
        ends_at: "2099-02-05T08:00:00.000Z",
      })
    ).status,
  ).toBe(409)
  expect((await save({ ...plan, id: crypto.randomUUID() })).status).toBe(409)
  const history = await call(schedule + "?id=" + plan.id + "&history=true")
  expect(await history.json()).toMatchObject({
    data: [
      { status: "cancelled", revision: 2 },
      { status: "planned", revision: 1 },
    ],
  })
})

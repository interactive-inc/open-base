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

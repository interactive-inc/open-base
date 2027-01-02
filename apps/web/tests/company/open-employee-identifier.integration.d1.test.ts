import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"

/** 別の台帳から移した、UUIDでないIDの従業員がサインインできる状態を作る。 */
async function setup(prefix = "/company/") {
  const api = await employedApiFixture(prefix, "", [
    "audit:read",
    "audit:export",
    "application:read:all",
    "notification:send",
  ])
  const { accountId, employeeId } = await addMigratedEmployee(api)
  const send = async (path: string, body?: unknown) => {
    const response = await api.call(path, body, undefined, undefined, undefined, {
      accountId,
      employeeId,
    })
    const text = await response.text()
    expect(response.status, text).toBeLessThan(300)
    return text
  }
  return { ...api, send, accountId, employeeId }
}

/** 書き出しの範囲は、秒までの日時で受ける。 */
const second = (at: Date, offset: number) =>
  new Date(at.getTime() + offset).toISOString().replace(/\.\d+Z$/, "Z")

test("UUIDでないIDの従業員も、本人の情報と監査を読み、通知を受け取り、申請の絞り込みに使える", async () => {
  const f = await setup()
  const { employeeId } = f

  expect(JSON.parse(await f.send("current-profile"))).toMatchObject({ id: employeeId })

  await f.send("audit-events")
  const listed = JSON.parse(await f.send("audit-events"))
  expect(listed.data).toMatchObject([
    { action: "audit.event.searched", actor_employee_id: employeeId },
  ])
  expect(JSON.parse(await f.send(`audit-events/${listed.data[0].event_id}`))).toMatchObject({
    actor_employee_id: employeeId,
  })
  expect(
    await f.send("audit-event-exports", {
      from: second(f.fixture.at, -86_400_000),
      to: second(f.fixture.at, 86_400_000),
    }),
  ).toContain(employeeId)

  expect(
    JSON.parse(
      await f.send("notifications", { recipient_employee_code: "W001", title: "Example" }),
    ),
  ).toMatchObject({ recipient_employee_id: employeeId })

  const applicant = encodeURIComponent(employeeId)
  expect(
    JSON.parse(await f.send(`application-requests/admin?applicant_id=${applicant}`)),
  ).toMatchObject({ data: [] })
})

test("移行した従業員の出退勤、再読、勤務予定、月計、休暇付与は同じIDを使う", async () => {
  const api = await setup("/")
  const { employeeId, accountId } = api
  const enabled = "shift,schedule,leave"
  await api.db.batch(
    [
      "shift:read",
      "shift:write",
      "shift:read:all",
      "schedule:read",
      "schedule:write",
      "schedule:read:all",
      "leave:read",
      "leave:write",
      "org:manage",
    ].map(api.grant),
  )
  const send = async (route: string, body?: unknown, now = "2099-01-02T01:00:00.000Z") => {
    const response = await api.call(
      "attendance/" + route,
      body,
      undefined,
      enabled,
      undefined,
      { accountId, employeeId },
      now,
    )
    expect(response.status, await response.clone().text()).toBe(200)
    return response.json()
  }
  const punch = { id: crypto.randomUUID(), expected_revision: 0, reason: "Record" }
  const start = "2099-01-02T00:00:00.000Z"
  const plan = {
    ...punch,
    id: crypto.randomUUID(),
    starts_at: start,
    ends_at: "2099-01-02T01:00:00.000Z",
  }
  await send("schedules", { ...plan, action: "plan" }, "2099-01-01T01:00:00.000Z")
  await send("shifts", { ...punch, action: "clock_in" }, start)
  await send("shifts", { ...punch, expected_revision: 1, action: "clock_out" })
  const filter = "employee_id=" + encodeURIComponent(employeeId)
  expect(await send("shifts?history=true&id=" + punch.id)).toMatchObject({
    data: [
      { employee_id: employeeId, worked_ms: 3600000 },
      { employee_id: employeeId, starts_at: start },
    ],
  })
  expect(await send("shifts?everyone=true&" + filter)).toMatchObject({ data: [{ id: punch.id }] })
  expect(await send("totals?from=2099-01&to=2099-01&" + filter)).toMatchObject({
    data: [{ employee_id: employeeId, worked_ms: 3600000, schedules: [{ id: plan.id }] }],
  })
  const grant = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    employee_id: employeeId,
    unit: "day",
    category: "special",
    amount: 1,
    granted_on: "2099-01-01",
    expires_on: "2099-12-31",
    carryover: null,
    policy_version: "v1",
    reference: "policy",
  }
  const saved = await api.call("attendance/leave/grants", grant, undefined, enabled)
  expect(saved.status, await saved.clone().text()).toBe(200)
  expect(await send("leave/grants?" + filter)).toMatchObject({
    data: [{ employee_id: employeeId }],
  })
})

test("業務の責任者のIDは移行した表記を保ち、空白を含むIDと実在しない責任者は拒否する", async () => {
  const api = await setup("/work/routines/")
  const { employeeId } = api
  await api.db.batch(["routine:manage", "routine:read"].map(api.grant))
  const save = (owner: string) =>
    api.call(
      "definitions",
      {
        slug: "monthly-report",
        expected_revision: 0,
        name: "Monthly report",
        description: "",
        owner_employee_id: owner,
        status: "active",
        reason: "Register",
      },
      undefined,
      "routine",
    )
  expect((await save("EMP 1")).status).toBe(400)
  expect((await save("EMP-unknown")).status).toBe(422)
  const saved = await save(employeeId)
  expect(saved.status, await saved.clone().text()).toBe(200)
  const result = await api.call("definitions?slug=monthly-report", undefined, undefined, "routine")
  expect(await result.json()).toMatchObject({ data: [{ owner_employee_id: employeeId }] })
})

test("移行した従業員を称賛・面談・調査の相手として指定する", async () => {
  const api = await employedApiFixture(
    "/talent/",
    "recognition,meeting,survey",
    ["recognition", "meeting", "survey"].flatMap((key) => [key + ":read", key + ":write"]),
  )
  const { employeeId } = await addMigratedEmployee(api)
  const create = async (path: string, fields: Record<string, unknown>) => {
    const response = await api.call(path, {
      id: crypto.randomUUID(),
      expected_revision: 0,
      ...fields,
    })
    expect(response.status, await response.text()).toBe(200)
  }
  await create("recognition", {
    recipient_id: employeeId,
    points: 1,
    message: "Thanks",
    status: "given",
  })
  await create("meetings", {
    name: "Review",
    partner_id: employeeId,
    action: "record",
    notes: "Done",
    follow_up: null,
    starts_at: "2025-01-01T09:00:00.000Z",
    ends_at: "2025-01-01T10:00:00.000Z",
  })
  await create("surveys", {
    name: "Example",
    action: "draft",
    participants: [employeeId],
    questions: ["How?"],
    deadline: "2099-01-01T00:00:00.000Z",
  })
})

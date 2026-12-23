import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

type Json = Record<string, unknown>

const root = "safety/driving"
const checks = `${root}/alcohol-checks`

async function setup(
  permissions: string[] = ["vehicle:read", "vehicle:write", "driving:read", "driving:write"],
) {
  const api = await employedApiFixture("/", "vehicle,driving", permissions, 0)
  const now = new Date(api.fixture.context.env.NOW)
  /** 会社の今日。会社の時刻は日本時間。 */
  const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
  const save = async (path: string, body: Json, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, text: await response.text() }
  }
  const list = async (path: string) => {
    const response = await api.call(path)
    if (response.status !== 200) {
      throw new Error(`${path} ${response.status} ${await response.text()}`)
    }
    return (await response.json()) as { data: Json[]; next_offset: number | null }
  }
  const remove = async (path: string, id: unknown, revision: number) => {
    const response = await api.call(
      `${path}/${String(id)}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
    return { status: response.status, text: await response.text() }
  }
  return { ...api, now, today, save, list, remove }
}

/** 車両と検知器を登録し、確認の本文を作る関数を返す。 */
async function prepared(permissions?: string[]) {
  const api = await setup(permissions)
  const vehicle = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    registration_number: "Example 1",
    kind: "automobile",
    name: "Example van",
    capacity: 5,
    home_base: "Head office",
    holding: "owned",
    holding_reference: null,
    inspection_expires_on: null,
    compulsory_insurance_expires_on: null,
    voluntary_insurance_expires_on: null,
    status: "in_service",
    effective_on: "2020-04-01",
  }
  const detector = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    label: "Example 1",
    home_base: "Head office",
    status: "in_use",
    reason: null,
  }
  expect((await api.save("asset/vehicles", vehicle)).status).toBe(200)
  expect(await api.save(`${root}/detectors`, detector)).toMatchObject({ status: 200 })
  const [reader, driver, checker] = api.fixture.people.map((item) => item.employeeId)
  const checkOf = (driverId: unknown, patch: Json = {}): Json => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    phase: "before",
    driver_employee_id: driverId,
    checker_employee_id: checker,
    vehicle_id: vehicle.id,
    checked_at: "2020-05-01T08:00:00+09:00",
    observation: { method: "in_person", note: null },
    detector: { detector_id: detector.id, result: "absent" },
    instruction: null,
    recorded_on: api.today,
    status: "recorded",
    reason: null,
    ...patch,
  })
  return { ...api, vehicle, detector, reader, driver, checkOf }
}

test("酒気帯びの確認は本人にだけ見せ、選任中の管理者と全員を読む権限を持つ人には全員を見せる", async () => {
  const { save, list, call, grant, reader, driver, checkOf } = await prepared()
  const [own, other] = [checkOf(reader), checkOf(driver)]
  expect(await save(checks, own)).toMatchObject({ status: 200 })
  expect((await save(checks, other)).status).toBe(200)
  const mine = (await list(checks)).data
  expect(mine).toMatchObject([{ id: own.id }])
  expect(mine[0]?.retain_until).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect((await list(`${checks}?id=${String(other.id)}`)).data).toEqual([])
  expect((await list(`${checks}?id=${String(other.id)}&history=true`)).data).toEqual([])
  expect((await call(`${checks}?driver_employee_id=${driver}`)).status).toBe(403)

  const manager = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    role: "manager",
    employee_id: reader,
    home_base: "Head office",
    starts_on: "2020-04-01",
    ends_on: null as string | null,
    appointment_notice: null,
    dismissal_notice: null,
    status: "designated",
    reason: null as string | null,
  }
  expect(await save(`${root}/managers`, manager)).toMatchObject({ status: 200 })
  expect((await list(`${root}/managers?employee_id=${reader}`)).data).toMatchObject([
    { appointment_notice_due_on: "2020-04-16", dismissal_notice_due_on: null },
  ])
  expect((await list(checks)).data).toHaveLength(2)
  const dismissed = { ...manager, expected_revision: 1, ends_on: "2020-06-01", reason: "Moved" }
  expect(await save(`${root}/managers`, dismissed)).toMatchObject({ status: 200 })
  expect((await list(checks)).data).toHaveLength(1)
  await grant("driving:read:all").run()
  expect((await list(`${checks}?driver_employee_id=${driver}`)).data).toHaveLength(1)
})

test("確認は台帳の車両と名簿の従業員だけを指し、未来の時刻と車両を読めない人を拒む", async () => {
  const { save, driver, checkOf } = await prepared()
  for (const [patch, status, code] of [
    [{ vehicle_id: crypto.randomUUID() }, 404, "vehicle_not_found"],
    [{ checker_employee_id: crypto.randomUUID() }, 404, "employee_not_found"],
    [{ checked_at: "2999-01-01T00:00:00Z" }, 409, "alcohol_check_in_future"],
    [{ recorded_on: "2020-05-01" }, 409, "alcohol_check_date_invalid"],
  ] as const) {
    expect(await save(checks, checkOf(driver, patch))).toMatchObject({
      status,
      text: expect.stringContaining(code),
    })
  }
  const check = checkOf(driver, { detector: null })
  expect((await save(checks, check)).status).toBe(200)
  const voided = { ...check, expected_revision: 1, status: "voided", reason: "Mistake" }
  expect((await save(checks, voided)).status).toBe(200)
  expect((await save(checks, { ...voided, expected_revision: 2 })).status).toBe(409)

  const unable = await setup(["driving:read", "driving:write"])
  expect((await unable.save(checks, checkOf(driver))).status).toBe(403)
})

test("検知器の点検と運転の日誌を記録し、検知器と車両で絞れる", async () => {
  const { save, list, today, detector, vehicle, driver } = await prepared()
  const maintenance = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    detector_id: detector.id,
    performed_on: "2020-05-01",
    performer_employee_id: driver,
    kind: "operation_check",
    result: "working",
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
  }
  expect(await save(`${root}/maintenances`, maintenance)).toMatchObject({ status: 200 })
  expect((await list(`${root}/maintenances?detector_id=${detector.id}`)).data).toHaveLength(1)
  expect((await list(`${root}/maintenances?detector_id=${crypto.randomUUID()}`)).data).toEqual([])
  expect(
    await save(`${root}/maintenances`, {
      ...maintenance,
      id: crypto.randomUUID(),
      detector_id: crypto.randomUUID(),
    }),
  ).toMatchObject({ status: 404 })
  const log = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    driver_employee_id: driver,
    vehicle_id: vehicle.id,
    started_at: "2020-05-01T09:00:00+09:00",
    ended_at: "2020-05-01T10:00:00+09:00",
    distance_km: 12.5,
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
  }
  expect(await save(`${root}/logs`, log)).toMatchObject({ status: 200 })
  for (const [patch, code] of [
    [{ vehicle_id: crypto.randomUUID() }, "vehicle_not_found"],
    [{ driver_employee_id: crypto.randomUUID() }, "employee_not_found"],
  ] as const) {
    expect(await save(`${root}/logs`, { ...log, ...patch, id: crypto.randomUUID() })).toMatchObject(
      {
        status: 404,
        text: expect.stringContaining(code),
      },
    )
  }
  expect((await list(`${root}/logs?vehicle_id=${vehicle.id}`)).data).toMatchObject([
    { id: log.id, distance_km: 12.5 },
  ])
  expect((await list(`${root}/detectors?home_base=Branch`)).data).toEqual([])
})

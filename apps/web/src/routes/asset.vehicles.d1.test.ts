import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { countAuditEvents } from "@tests/count-audit-events"

type Json = Record<string, unknown>

const vehicles = "asset/vehicles"

async function setup(permissions: string[] = ["vehicle:read", "vehicle:write"]) {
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

function vehicleOf(patch: Json = {}): Json {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    registration_number: "Example 1",
    kind: "automobile",
    name: "Example van",
    capacity: 5,
    home_base: "Head office",
    holding: "owned",
    holding_reference: null,
    inspection_expires_on: "2028-03-31",
    compulsory_insurance_expires_on: null,
    voluntary_insurance_expires_on: null,
    status: "in_service",
    effective_on: "2020-04-01",
    ...patch,
  }
}

test("社用車は理由を省いて登録し直せ、再送は同じ版を返し、読んだ版で全ての版ごと消せる", async () => {
  const { save, list, remove, db } = await setup()
  const vehicle = vehicleOf()
  const key = crypto.randomUUID()
  expect((await save(vehicles, vehicle, key)).status).toBe(200)
  expect((await save(vehicles, vehicle, key)).status).toBe(200)
  expect(await save(vehicles, { ...vehicle, name: "Other" }, key)).toMatchObject({
    status: 409,
    text: expect.stringContaining("idempotency_key_reused"),
  })
  expect(await save(vehicles, vehicleOf())).toMatchObject({ status: 409 })
  expect((await save(vehicles, vehicle, "not-a-uuid")).status).toBe(400)
  expect((await save(vehicles, vehicleOf({ holding: "leased" }))).status).toBe(400)
  const changed = { ...vehicle, expected_revision: 1, home_base: "Branch" }
  expect((await save(vehicles, changed)).status).toBe(200)
  expect((await list(`${vehicles}?search=van`)).data).toMatchObject([
    { id: vehicle.id, revision: 2, home_base: "Branch" },
  ])
  expect((await list(`${vehicles}?id=${String(vehicle.id)}&history=true`)).data).toHaveLength(2)
  expect((await remove(vehicles, vehicle.id, 1)).status).toBe(409)
  expect((await remove(vehicles, vehicle.id, 2)).status).toBe(200)
  expect((await remove(vehicles, vehicle.id, 2)).status).toBe(404)
  expect(await countAuditEvents(db, "vehicle.record.deleted", String(vehicle.id))).toBe(0)
})

test("機能と権限の無い人には社用車を扱わせず、運転の日誌が指す車両は消さない", async () => {
  const reader = await setup(["vehicle:read"])
  expect((await reader.save(vehicles, vehicleOf())).status).toBe(403)
  expect((await reader.call(vehicles, undefined, undefined, "none")).status).toBe(404)

  const { save, remove, person, today } = await setup([
    "vehicle:read",
    "vehicle:write",
    "driving:read",
    "driving:write",
  ])
  const vehicle = vehicleOf()
  expect((await save(vehicles, vehicle)).status).toBe(200)
  expect(
    await save("safety/driving/logs", {
      id: crypto.randomUUID(),
      expected_revision: 0,
      driver_employee_id: person.employeeId,
      vehicle_id: vehicle.id,
      started_at: "2020-05-01T09:00:00+09:00",
      ended_at: "2020-05-01T10:00:00+09:00",
      distance_km: 10,
      note: null,
      recorded_on: today,
      status: "recorded",
      reason: null,
    }),
  ).toMatchObject({ status: 200 })
  expect(await remove(vehicles, vehicle.id, 1)).toMatchObject({
    status: 409,
    text: expect.stringContaining("vehicle_referenced"),
  })
})

test("満了日のいずれかと本拠で絞り、集計は最新版の保有台数だけを本拠ごとに数える", async () => {
  const { save, call, list } = await setup()
  const van = vehicleOf()
  const spare = vehicleOf({
    registration_number: "Other",
    inspection_expires_on: null,
    voluntary_insurance_expires_on: "2027-01-01",
    status: "out_of_service",
  })
  expect((await save(vehicles, van)).status).toBe(200)
  expect((await save(vehicles, spare)).status).toBe(200)
  expect((await save(vehicles, { ...van, expected_revision: 1, home_base: "West" })).status).toBe(
    200,
  )
  expect((await list(`${vehicles}?expires_by=2027-01-01`)).data).toMatchObject([{ id: spare.id }])
  expect((await list(`${vehicles}?expires_by=2027-01-01&home_base=West`)).data).toEqual([])
  expect((await list(`${vehicles}?group_by=home_base`)).data).toEqual([
    { home_base: "Head office", total: 1, in_service: 0, out_of_service: 1 },
    { home_base: "West", total: 1, in_service: 1, out_of_service: 0 },
  ])
  expect((await call(`${vehicles}?group_by=home_base&search=van`)).status).toBe(400)
  expect((await save(vehicles, { ...van, expected_revision: 2, status: "disposed" })).status).toBe(
    200,
  )
  expect((await list(`${vehicles}?group_by=home_base`)).data).toHaveLength(1)
  expect((await list(`${vehicles}?expires_by=2030-01-01`)).data).toHaveLength(1)
})

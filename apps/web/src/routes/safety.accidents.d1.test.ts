import { addMigratedEmployee } from "@tests/company/add-migrated-employee.test-support"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

type Json = Record<string, unknown>

const accidents = "safety/accidents"
const reports = "safety/accidents/reports"

async function setup(permissions: string[] = ["accident:read", "accident:write"]) {
  const api = await employedApiFixture("/", "accident", permissions, 0)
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

test("災害に報告の出し方の目安を添え、同じ四半期の災害だけを四半期の報告に載せる", async () => {
  const api = await setup()
  const { save, list, today } = api
  const employee = (await addMigratedEmployee(api)).employeeId
  const accidentOf = (patch: Json = {}): Json => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    employee_id: employee,
    occurred_at: "2024-05-01T10:00:00+09:00",
    place: "Example warehouse",
    circumstances: "Slipped on a wet floor.",
    outcome: "absence",
    absence_days: 2,
    document: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
    ...patch,
  })
  const accident = accidentOf()
  const key = crypto.randomUUID()
  expect(await save(accidents, accident, key)).toMatchObject({ status: 200 })
  expect((await save(accidents, accident, key)).status).toBe(200)
  expect(await save(accidents, accidentOf({ employee_id: crypto.randomUUID() }))).toMatchObject({
    status: 404,
    text: expect.stringContaining("employee_not_found"),
  })
  expect((await save(accidents, accidentOf({ outcome: "no_absence" }))).status).toBe(400)
  const later = accidentOf({ occurred_at: "2024-08-01T10:00:00+09:00" })
  expect((await save(accidents, later)).status).toBe(200)
  expect((await list(`${accidents}?id=${String(accident.id)}`)).data).toMatchObject([
    { report_due: { kind: "quarterly", year: 2024, quarter: 2, due_on: "2024-07-31" } },
  ])
  expect(
    (await list(`${accidents}?employee_id=${encodeURIComponent(employee)}&limit=1`)).next_offset,
  ).toBe(1)

  const report = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "quarterly",
    accident_ids: [accident.id],
    quarter: { year: 2024, quarter: 2 },
    submitted_on: "2024-07-20",
    reference: "Example 1",
    document: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
  }
  expect(await save(reports, { ...report, accident_ids: [accident.id, later.id] })).toMatchObject({
    status: 409,
    text: expect.stringContaining("accident_report_quarter_mismatch"),
  })
  expect(await save(reports, report)).toMatchObject({ status: 200 })
  expect((await list(`${reports}?accident_id=${String(accident.id)}`)).data).toHaveLength(1)
  expect((await list(`${reports}?accident_id=${String(later.id)}`)).data).toEqual([])
})

test("権限の無い人は災害の記録を読めない", async () => {
  const { call } = await setup([])
  expect((await call(accidents)).status).toBe(403)
  expect((await call(reports)).status).toBe(403)
  expect((await call(accidents, undefined, undefined, "none")).status).toBe(404)
})

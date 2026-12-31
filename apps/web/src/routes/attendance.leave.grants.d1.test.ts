import { localStatementSql } from "@tests/system/local-d1-fetch-client.test-support"
import { expect, test, vi } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"

const leave = "attendance/leave"
const grants = leave + "/grants"
const ordinary = ["leave:read", "leave:write"]

async function setup() {
  const api = await employedApiFixture("/", "leave", [...ordinary, "org:manage"])
  const worker = api.fixture.people[2]!
  await grantPermissions(api.db, worker.accountId, ordinary)
  const self = async (path: string, body?: unknown, key?: string) =>
    api.call(path, body, key, undefined, undefined, worker)
  const grant = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    employee_id: String(worker.employeeId),
    category: "annual",
    unit: "day",
    amount: 10,
    granted_on: "2024-01-01",
    expires_on: "2024-12-31",
    carryover: { limit: 5, expires_on: "2025-12-31" },
    policy_version: "FY24",
    reference: "rule 12",
  }
  const balance = async (on: string) => {
    const response = await self(grants + "?on=" + on)
    expect(response.status, await response.clone().text()).toBe(200)
    const page = (await response.json()) as { data: Array<{ balance: unknown }> }
    return page.data[0]?.balance
  }
  const notify = async (on: string) => {
    const notice = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      category: "annual",
      action: "notify",
      reason: "休暇",
      starts_at: on + "T00:00:00.000Z",
      ends_at: on + "T09:00:00.000Z",
    }
    const saved = await self(leave, notice)
    expect(saved.status, await saved.clone().text()).toBe(200)
    return { ...notice, expected_revision: 1, action: "take", reference: "work-record" }
  }
  const deduction = (amount: number) => ({
    grant_id: grant.id,
    grant_revision: 1,
    amount,
    unit: grant.unit,
  })
  return { ...api, self, worker, grant, balance, notify, deduction }
}

test("自己付与と他人の閲覧を断り、付与を本人と管理担当にだけ開示して訂正の履歴を残す", async () => {
  const { call, self, grant, person, balance } = await setup()
  expect((await call(grants, { ...grant, employee_id: String(person.employeeId) })).status).toBe(
    403,
  )
  expect((await self(grants, grant)).status).toBe(403)
  expect((await self(grants + "?employee_id=" + String(person.employeeId))).status).toBe(403)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    const saved = await call(grants, grant, key)
    expect(saved.status, await saved.clone().text()).toBe(200)
  }
  expect((await call(grants, { ...grant, amount: 11 }, key)).status).toBe(409)
  expect(await (await call(grants)).json()).toMatchObject({ data: [] })
  expect(await (await call(grants + "?employee_id=" + grant.employee_id)).json()).toMatchObject({
    data: [{ id: grant.id }],
  })
  expect(
    (await call(grants, { ...grant, expected_revision: 1, amount: 11, policy_version: "v2" }))
      .status,
  ).toBe(200)
  expect(await balance("2024-01-01")).toMatchObject({ granted: 11, available: 11 })
  expect(await (await self(grants + "?id=" + grant.id + "&history=true")).json()).toMatchObject({
    data: [
      { revision: 2, policy_version: "v2" },
      { revision: 1, policy_version: "FY24" },
    ],
  })
  expect((await self(grants + "?history=true")).status).toBe(400)
})

test("取得と訂正と取消を同じ台帳から数え、期限の翌日に上限を超える分を、最後に残りを失効させる", async () => {
  const { call, self, grant, balance, notify, deduction } = await setup()
  const saved = await call(grants, grant)
  expect(saved.status, await saved.clone().text()).toBe(200)
  expect(await balance("2023-12-31")).toMatchObject({ granted: 0, available: 0 })
  const first = await notify("2024-12-31")
  expect(await balance("2024-12-31")).toMatchObject({ available: 10 })
  const use = { ...first, deduction: deduction(1) }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    const result = await self(leave, use, key)
    expect(result.status, await result.clone().text()).toBe(200)
  }
  expect(await balance("2024-12-30")).toMatchObject({ used: 0 })
  expect(await balance("2024-12-31")).toMatchObject({ used: 1, available: 9, expired: 0 })
  expect(await balance("2025-01-01")).toMatchObject({ carried_over: 5, available: 5, expired: 4 })
  const later = await notify("2025-01-01")
  for (const invalid of [
    deduction(6),
    { ...deduction(1), unit: "hour" },
    { ...deduction(1), grant_revision: 2 },
  ]) {
    expect((await self(leave, { ...later, deduction: invalid })).status).toBe(409)
  }
  expect((await self(leave, { ...later, deduction: deduction(1) })).status).toBe(200)
  const corrected = { ...later, action: "correct", expected_revision: 2 }
  expect((await self(leave, corrected)).status).toBe(409)
  expect((await self(leave, { ...corrected, deduction: deduction(0.5) })).status).toBe(200)
  expect(await balance("2025-12-31")).toMatchObject({ used: 1.5, available: 4.5, expired: 4 })
  expect(await balance("2026-01-01")).toMatchObject({ used: 1.5, available: 0, expired: 8.5 })
  expect((await call(grants, { ...grant, expected_revision: 1, carryover: null })).status).toBe(409)
  expect((await self(leave, { ...later, action: "cancel", expected_revision: 3 })).status).toBe(200)
  expect(await balance("2025-12-31")).toMatchObject({ used: 1, available: 5 })
  expect(
    (await self(leave, { ...(await notify("2026-01-01")), deduction: deduction(1) })).status,
  ).toBe(409)
})

test("時間単位の残高を同時に使っても一件だけを確定する", async () => {
  const { call, self, grant, balance, notify, deduction } = await setup()
  expect((await call(grants, { ...grant, amount: 1, unit: "hour", carryover: null })).status).toBe(
    200,
  )
  const entries = [await notify("2024-01-02"), await notify("2024-01-03")]
  const responses = await Promise.all(
    entries.map((record) =>
      self(leave, { ...record, deduction: { ...deduction(1), unit: "hour" } }),
    ),
  )
  expect(responses.map((response) => response.status).sort((a, b) => a - b)).toEqual([200, 409])
  expect(await balance("2024-01-03")).toMatchObject({ used: 1, available: 0 })
})

test("一覧の読み取り中に付与と消化が進んでも、異なる時点を混ぜた残高は返さない", async () => {
  const { db, call, self, grant, balance, notify, deduction } = await setup()
  expect((await call(grants, { ...grant, amount: 5 })).status).toBe(200)
  const taken = await notify("2024-01-02")
  expect(await balance("2024-01-02")).toMatchObject({ available: 5 })
  const batch = db.batch.bind(db)
  let changed = false
  const interleave = vi.spyOn(db, "batch").mockImplementation(async (statements) => {
    if (
      !changed &&
      statements.some((statement) =>
        localStatementSql(statement).includes("INDEXED BY leave_deductions"),
      )
    ) {
      changed = true
      expect((await call(grants, { ...grant, expected_revision: 1 })).status).toBe(200)
      expect(
        (await self(leave, { ...taken, deduction: { ...deduction(2), grant_revision: 2 } })).status,
      ).toBe(200)
    }
    return batch(statements)
  })
  try {
    const response = await self(grants + "?on=2024-01-02")
    expect(changed).toBe(true)
    expect(response.status, await response.clone().text()).toBe(409)
    expect(await response.json()).toMatchObject({ error: "leave_grant_changed" })
  } finally {
    interleave.mockRestore()
  }
  expect(await balance("2024-01-02")).toMatchObject({ granted: 10, used: 2, available: 8 })
})

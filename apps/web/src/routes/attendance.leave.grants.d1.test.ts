import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { storeLedgerVersions } from "@tests/company/store-ledger-versions.test-support"
import { endEmployment } from "@tests/company/end-employment.test-support"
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
        (await self(leave, { ...taken, deduction: { ...deduction(1), grant_revision: 2 } })).status,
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
  expect(await balance("2024-01-02")).toMatchObject({ granted: 10, used: 1, available: 9 })
})

test("一覧取得中に新設した付与へ消化を移すと再読を求める", async () => {
  const { db, call, self, grant, notify, deduction } = await setup()
  expect((await call(grants, grant)).status).toBe(200)
  const item = await notify("2024-04-01")
  expect((await self(leave, { ...item, deduction: deduction(1) })).status).toBe(200)
  const b = { ...grant, id: crypto.randomUUID(), granted_on: "2024-03-01" }
  const batch = db.batch.bind(db)
  let changed = false
  const watch = vi.spyOn(db, "batch").mockImplementation(async (statements) => {
    if (
      !changed &&
      statements.some((s) => localStatementSql(s).includes("INDEXED BY leave_deductions"))
    ) {
      changed = true
      expect((await call(grants, b)).status).toBe(200)
      expect(
        (
          await self(leave, {
            ...item,
            expected_revision: 2,
            action: "correct",
            deduction: { ...deduction(1), grant_id: b.id },
          })
        ).status,
      ).toBe(200)
    }
    return batch(statements)
  })
  try {
    const response = await self(grants + "?on=2024-12-30")
    expect(changed).toBe(true)
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ error: "leave_grant_changed" })
  } finally {
    watch.mockRestore()
  }
  expect(await (await self(grants + "?id=" + b.id + "&on=2024-12-30")).json()).toMatchObject({
    data: [
      {
        balance: { used: 1 },
        deductions: [{ id: item.id, revision: 3, grant_revision: 1, included: true }],
      },
    ],
  })
})

test("年休の未照合実績を担当者が本人の理由や根拠を読まずに特定し、過大消化を断る", async () => {
  const { call, self, grant, notify, deduction, person } = await setup()
  const annual_basis = { kind: "statutory", base_date: "2024-01-01" }
  expect(
    (await call(grants, { ...grant, annual_basis, expires_on: "2025-12-31", carryover: null }))
      .status,
  ).toBe(200)
  const item = await notify("2024-04-01")
  expect((await self(leave, { ...item, deduction: deduction(5) })).status).toBe(409)
  expect((await self(leave, item)).status).toBe(200)
  expect((await self(leave + "?employee_id=" + person.employeeId)).status).toBe(403)
  const path = leave + "?employee_id=" + grant.employee_id + "&search=annual"
  const response = await call(path)
  const report = await response.text()
  expect(report).not.toMatch(/reason|reference|work-record|actor_account_id|休暇/)
  expect(JSON.parse(report)).toMatchObject({
    data: [{ id: item.id, revision: 2, reconciliation: "unlinked", deduction: null }],
  })
  expect(
    (
      await self(leave, {
        ...item,
        action: "correct",
        expected_revision: 2,
        deduction: deduction(0.5),
      })
    ).status,
  ).toBe(200)
  expect(await (await call(path)).json()).toMatchObject({
    data: [{ id: item.id, revision: 3, reconciliation: "linked", deduction: deduction(0.5) }],
  })
  expect(await (await self(grants + "?on=2024-04-01")).json()).toMatchObject({
    data: [{ annual_basis, balance: { used: 0.5 }, deductions: [{ id: item.id, revision: 3 }] }],
  })
})

test("最終日の終日休暇を退職後に担当者だけが確定・訂正・取消でき、本人の利用期間は延ばさない", async () => {
  const { db, call, worker, grant } = await setup()
  await endEmployment(db, grant.employee_id, "2099-02-04")
  const rec = {
    id: crypto.randomUUID(),
    reason: "休暇",
    expected_revision: 0,
    action: "notify",
    category: "annual",
    starts_at: "2099-02-02T15:00:00.000Z",
    ends_at: "2099-02-03T15:00:00.000Z",
  }
  const take = { ...rec, reference: "attendance", expected_revision: 1, action: "take" }
  const save = (data: unknown, at: string) =>
    call(leave, data, undefined, undefined, undefined, worker, at)
  const managed = { ...take, retired_employee_id: grant.employee_id, reason: "照合済" }
  const admin = (data: unknown, key = crypto.randomUUID()) =>
    call(leave, data, key, undefined, undefined, undefined, rec.ends_at)
  expect((await save(rec, "2099-02-02T04:00:00.000Z")).status).toBe(200)
  expect((await save(take, "2099-02-03T14:59:59.000Z")).status).toBe(409)
  expect(
    (
      await call(
        leave,
        managed,
        undefined,
        undefined,
        undefined,
        undefined,
        "2099-02-03T14:59:59.000Z",
      )
    ).status,
  ).toBe(403)
  expect([401, 403]).toContain((await save(take, rec.ends_at)).status)
  expect((await admin({ ...managed, reference: undefined })).status).toBe(400)
  for (const command of [
    managed,
    { ...managed, action: "correct", expected_revision: 2 },
    { ...managed, action: "cancel", expected_revision: 3 },
  ]) {
    const key = crypto.randomUUID()
    for (let i = 0; i < 2; i++) {
      const result = await admin(command, key)
      expect(result.status, await result.clone().text()).toBe(200)
      expect(await result.json()).toMatchObject({
        id: rec.id,
        revision: command.expected_revision + 1,
      })
    }
    expect((await admin(command)).status).toBe(409)
  }
  const history = await call(
    leave + "?employee_id=" + grant.employee_id + "&history=true&id=" + rec.id,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    rec.ends_at,
  )
  expect(await history.json()).toMatchObject({
    data: [
      { revision: 4, status: "cancelled" },
      { revision: 3, status: "taken" },
      { revision: 2, status: "taken" },
      { revision: 1, status: "notified" },
    ],
  })
})

test("協定を記録した年休の時間消化と日消化を一つの付与から差し引き、訂正でも枠を守る", async () => {
  const { call, self, grant, notify, deduction, balance } = await setup()
  const hourly = { hours_per_day: 7, allocated_hours: 5, agreement: "agreement" }
  const statutory = {
    ...grant,
    amount: 1,
    expires_on: "2025-12-31",
    carryover: null,
    annual_basis: { kind: "statutory", base_date: grant.granted_on, hourly },
  }
  expect((await call(grants, { ...statutory, unit: "hour" })).status).toBe(400)
  expect((await call(grants, statutory)).status).toBe(200)
  const first = await notify("2024-04-01")
  const hours = (amount: number) => ({ ...deduction(amount), unit: "hour" })
  for (const amount of [0.5, 6]) {
    expect((await self(leave, { ...first, deduction: hours(amount) })).status).toBe(409)
  }
  expect((await self(leave, { ...first, deduction: hours(3) })).status).toBe(200)
  const later = await notify("2024-04-02")
  expect((await self(leave, { ...later, deduction: hours(3) })).status).toBe(409)
  expect((await self(leave, { ...later, deduction: deduction(1) })).status).toBe(409)
  expect((await self(leave, { ...later, deduction: deduction(0.5) })).status).toBe(200)
  expect(await balance("2024-04-02")).toMatchObject({ used: 6.5 / 7, available: 0.5 / 7 })
  expect(
    (await self(leave, { ...first, action: "correct", expected_revision: 2, deduction: hours(4) }))
      .status,
  ).toBe(409)
  expect((await self(leave, { ...first, action: "cancel", expected_revision: 2 })).status).toBe(200)
  expect(await balance("2024-04-02")).toMatchObject({ used: 0.5, available: 0.5 })
})

test("再雇用中は旧期間の担当者操作を再送でも拒み、再退職後は旧雇用の実績を訂正できる", async () => {
  const { call, db, worker, grant } = await setup()
  await endEmployment(db, grant.employee_id, "2099-02-04")
  const record = {
    id: crypto.randomUUID(),
    action: "notify",
    category: "annual",
    expected_revision: 0,
    reason: "休暇",
    starts_at: "2099-02-02T15:00:00.000Z",
    ends_at: "2099-02-03T15:00:00.000Z",
  }
  expect(
    (await call(leave, record, undefined, undefined, undefined, worker, "2099-02-01T00:00:00.000Z"))
      .status,
  ).toBe(200)
  const key = crypto.randomUUID()
  const take = {
    ...record,
    action: "take",
    retired_employee_id: grant.employee_id,
    reference: "evidence",
    expected_revision: 1,
  }
  const admin = (cmd: unknown, at: string, retry = crypto.randomUUID()) =>
    call(leave, cmd, retry, undefined, undefined, undefined, at)
  expect((await admin(take, record.ends_at, key)).status).toBe(200)
  await storeLedgerVersions(db, [
    {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "employment",
      state: "active",
      id: "rehire",
      revision: 1,
      effectiveFrom: CalendarDateValue.restore("2099-02-06"),
      effectiveTo: CalendarDateValue.restore("2099-03-01"),
      attributes: { employeeId: grant.employee_id, status: "ACTIVE", employmentType: "FULL_TIME" },
    },
  ])
  expect((await admin(take, "2099-02-07T00:00:00.000Z", key)).status).toBe(403)
  const after = "2099-03-02T00:00:00.000Z"
  expect((await admin(take, after, key)).status).toBe(200)
  const correct = { ...take, action: "correct", expected_revision: 2 }
  expect(
    (
      await admin(
        { ...correct, starts_at: "2099-02-08T00:00:00.000Z", ends_at: "2099-02-08T09:00:00.000Z" },
        after,
      )
    ).status,
  ).toBe(409)
  expect((await admin(correct, after)).status).toBe(200)
  expect((await admin({ ...correct, action: "cancel", expected_revision: 3 }, after)).status).toBe(
    200,
  )
})

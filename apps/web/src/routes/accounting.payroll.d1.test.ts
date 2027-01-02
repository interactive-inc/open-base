import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"

type Json = Record<string, unknown>

const root = "accounting/payroll/results"

/** 給与を記録する人（person）、本人の分だけを読める人、権限の無い人を用意する。 */
async function setup() {
  const api = await employedApiFixture("/", "payroll", ["payroll:read", "payroll:write"], 0)
  const own = api.fixture.people[2]!
  const none = api.fixture.people[3]!
  await grantPermissions(api.db, own.accountId, ["payroll:read_own"])
  const resultOf = (extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    employee_id: own.employeeId,
    kind: "salary",
    period: { starts_on: "2020-04-01", ends_on: "2020-04-30" },
    paid_on: "2020-05-25",
    source: { name: "Example Payroll", reference: "2020-05-1" },
    attendance: {
      work_days_hundredths: 2050,
      work_minutes: 9840,
      overtime_minutes: 600,
      holiday_minutes: 0,
      night_minutes: 0,
    },
    earnings: [
      { name: "Base pay", amount_yen: 300000 },
      { name: "Absence", amount_yen: -10000 },
    ],
    deductions: [{ name: "Income tax", amount_yen: 20000 }],
    employer_costs: [{ name: "Health insurance", amount_yen: 15000 }],
    gross_yen: 290000,
    deductions_yen: 20000,
    net_yen: 270000,
    status: "recorded",
    reason: "Received",
    ...extra,
  })
  const call = async (path: string, body?: Json, as = api.person, key?: string) => {
    const response = await api.call(path, body, key, undefined, undefined, as)
    const text = await response.text()
    return {
      status: response.status,
      text,
      data: response.status === 200 && !body ? (JSON.parse(text) as { data: Json[] }).data : [],
    }
  }
  return { ...api, own, none, resultOf, call }
}

test("外の仕組みの結果を記録し、訂正し、取り消す。同じ支払は二度受けず、合計の合わない結果は断る", async () => {
  const { call, resultOf, person } = await setup()
  const result = resultOf()
  const key = crypto.randomUUID()
  expect(await call(root, result, person, key)).toMatchObject({ status: 200 })
  expect(await call(root, result, person, key)).toMatchObject({ status: 200 })
  const code = async (body: Json) => {
    const response = await call(root, body)
    expect(response.status).toBe(409)
    return response.text
  }
  expect(await code({ ...result, id: crypto.randomUUID() })).toContain("payroll_result_duplicate")
  expect(await code(resultOf({ employee_id: crypto.randomUUID() }))).toContain(
    "payroll_result_employee_unavailable",
  )
  expect((await call(root, resultOf({ net_yen: 1 }))).status).toBe(400)
  expect((await call(root, resultOf({ attendance: null }))).status).toBe(400)
  const corrected = { ...result, expected_revision: 1, paid_on: "2020-05-26", reason: "Pay day" }
  expect(await call(root, corrected)).toMatchObject({ status: 200 })
  expect(await code({ ...corrected, expected_revision: 2, kind: "bonus" })).toContain(
    "invalid_payroll_result_transition",
  )
  const voided = { ...corrected, expected_revision: 2, status: "voided", reason: "Wrong person" }
  expect(await code({ ...voided, paid_on: "2020-05-27" })).toContain(
    "invalid_payroll_result_transition",
  )
  expect(await call(root, voided)).toMatchObject({ status: 200 })
  expect(await code({ ...corrected, expected_revision: 3 })).toContain("payroll_result_voided")
  // 取り消した後は、同じ支払を新しい記録で受けられる。
  expect(
    await call(root, { ...corrected, id: crypto.randomUUID(), expected_revision: 0 }),
  ).toMatchObject({ status: 200 })
  expect((await call(`${root}?id=${result.id}&history=true`)).data).toHaveLength(3)
})

test("全員を読む権限の無い人には本人の結果だけを返し、月ごとの合計と監査に個人の額を出さない", async () => {
  const { call, resultOf, own, none, person, db } = await setup()
  const result = resultOf()
  await call(root, result)
  await call(root, resultOf({ employee_id: person.employeeId, paid_on: "2020-05-31" }))
  await call(
    root,
    resultOf({ kind: "bonus", attendance: null, employer_costs: [], paid_on: "2020-06-01" }),
  )
  expect((await call(root)).data).toHaveLength(3)
  expect(
    (await call(`${root}?employee_id=${own.employeeId}&paid_to=2020-05-31`)).data,
  ).toHaveLength(1)
  const mine = await call(root, undefined, own)
  expect(mine.data).toHaveLength(2)
  expect(mine.data.every((row) => row.employee_id === own.employeeId)).toBe(true)
  expect((await call(`${root}?employee_id=${person.employeeId}`, undefined, own)).status).toBe(403)
  expect((await call(`${root}/totals?from=2020-05&to=2020-06`, undefined, own)).status).toBe(403)
  expect((await call(root, resultOf(), own)).status).toBe(403)
  expect((await call(root, undefined, none)).status).toBe(403)
  expect((await call(`${root}/totals?from=2020-05&to=2020-06`)).data).toEqual([
    {
      month: "2020-05",
      kind: "salary",
      results: 2,
      gross_yen: 580000,
      deductions_yen: 40000,
      net_yen: 540000,
      employer_costs_yen: 30000,
    },
    {
      month: "2020-06",
      kind: "bonus",
      results: 1,
      gross_yen: 290000,
      deductions_yen: 20000,
      net_yen: 270000,
      employer_costs_yen: 0,
    },
  ])
  const audited = JSON.stringify(
    (
      await db
        .prepare("SELECT * FROM system_audit_events WHERE target_type = 'payroll_result'")
        .all()
    ).results,
  )
  expect(audited).toContain(result.id)
  expect(audited).not.toContain("290000")
  expect(audited).not.toContain("Base pay")
})

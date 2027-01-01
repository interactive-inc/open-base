import { CompanyLedgerFixture } from "@open-base/core/company/revision/test/company-ledger-fixture.test-support"
import { ResolveLiveEmployeeAccess } from "@open-base/core/company/workforce/interface/queries/resolve-live-employee-access"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

const working = WorkforceIdValue.restore("employee", testLiteralId("employee:working"))
const resting = WorkforceIdValue.restore("employee", testLiteralId("employee:resting"))
const missing = WorkforceIdValue.restore("employee", testLiteralId("employee:missing"))

/** 2026-09-30 まで在籍する人と、2026-07-01 から休職する人がいる会社。 */
async function company() {
  const fixture = await CompanyLedgerFixture.create()
  const refused = await fixture.write("2026-01-05T00:00:00Z", [
    ...[working, resting].flatMap((id) => [
      fixture.record("person", `person:${id}`, {
        officialName: "Example",
        email: null,
        phone: null,
      }),
      fixture.record("employee", id, { personId: `person:${id}`, employeeCode: null }),
    ]),
    fixture.record(
      "employment",
      testLiteralId("employment:working"),
      { employeeId: working, status: "ACTIVE", employmentType: "FULL_TIME" },
      { to: "2026-10-01" },
    ),
    fixture.record("employment", testLiteralId("employment:resting"), {
      employeeId: resting,
      status: "ACTIVE",
      employmentType: "FULL_TIME",
    }),
    fixture.record(
      "employment",
      testLiteralId("employment:resting"),
      { employeeId: resting, status: "ON_LEAVE", employmentType: "FULL_TIME" },
      { revision: 2, from: "2026-07-01" },
    ),
  ])
  if (refused !== null) {
    throw refused
  }
  return fixture
}

test("在籍、休職、未在籍を人ごとに区別し、会社の営業日の境目で切り替える", async () => {
  const fixture = await company()
  const read = async (now: string) => {
    const accesses = await new ResolveLiveEmployeeAccess(fixture.context(now)).resolveMany([
      working,
      resting,
      working,
      missing,
    ])
    return accesses instanceof Error
      ? accesses
      : [...accesses.values()].map((access) => access?.status)
  }
  expect(await read("2025-12-31T14:59:59Z")).toEqual([undefined, undefined, undefined])
  expect(await read("2026-06-30T14:59:59Z")).toEqual(["ACTIVE", "ACTIVE", undefined])
  expect(await read("2026-06-30T15:00:00Z")).toEqual(["ACTIVE", "ON_LEAVE", undefined])
  expect(await read("2026-09-30T14:59:59Z")).toEqual(["ACTIVE", "ON_LEAVE", undefined])
  expect(await read("2026-09-30T15:00:00Z")).toEqual([undefined, "ON_LEAVE", undefined])

  const access = new ResolveLiveEmployeeAccess(fixture.context("2026-09-30T14:59:59Z"))
  expect(await access.resolveLiveEmployeeAccess(working)).toEqual({
    status: "ACTIVE",
    source: "employment",
    businessDate: "2026-09-30",
    projected: false,
  })
  expect(await access.resolveMany([])).toEqual(new Map())
})

test("会社の時間帯が無いときとDBの障害を、未在籍として扱わない", async () => {
  const fixture = await company()
  const withoutZone = new ResolveLiveEmployeeAccess(createContext(fixture.database))
  expect(await withoutZone.resolveLiveEmployeeAccess(working)).toMatchObject({
    code: "company_timezone_unavailable",
  })

  await execSql(fixture.database, "ALTER TABLE company_employees RENAME TO company_employees_gone")
  const access = new ResolveLiveEmployeeAccess(fixture.context("2026-09-01T00:00:00Z"))
  expect(await access.resolveLiveEmployeeAccess(working)).toMatchObject({
    code: "company_day_unavailable",
  })
})

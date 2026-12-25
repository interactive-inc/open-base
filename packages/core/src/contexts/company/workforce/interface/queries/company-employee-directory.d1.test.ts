import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyLedgerFixture } from "@open-base/core/company/revision/test/company-ledger-fixture.test-support"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { storeLedgerVersions } from "@tests/company/store-ledger-versions.test-support"
import {
  testAccountId,
  testDerivedId,
  testLiteralId,
} from "@tests/system/system-test-id.test-support"
import { expect, test, vi } from "vitest"

const employeeId = WorkforceIdValue.restore("employee", testLiteralId("employee:1"))
const employmentId = testLiteralId("employment:1")
const unitId = testLiteralId("unit:1")
const accountId = new AccountIdValue({ value: testAccountId("account:1") }).value
const page = { query: null, organizationUnit: null, status: null, limit: 10, offset: 0 }
const recordedAt = "2026-01-05T00:00:00Z"

function employment(fixture: CompanyLedgerFixture, options: Parameters<typeof fixture.record>[3]) {
  return fixture.record(
    "employment",
    employmentId,
    { employeeId, status: "ACTIVE", employmentType: "FULL_TIME" },
    options,
  )
}

function person(fixture: CompanyLedgerFixture, key: string, name: string, code: string) {
  return [
    fixture.record("person", `person:${key}`, { officialName: name, email: null, phone: null }),
    fixture.record("employee", testLiteralId(`employee:${key}`), {
      personId: `person:${key}`,
      employeeCode: code,
    }),
  ]
}

/** 2026-09-30 が最後の在籍日の従業員が一人いる会社。 */
async function company(resources: (f: CompanyLedgerFixture) => CompanyResourceDraft[] = () => []) {
  const fixture = await CompanyLedgerFixture.create()
  await save(fixture, [
    ...person(fixture, "1", "見本 花子", "E001"),
    employment(fixture, { to: "2026-10-01" }),
    ...resources(fixture),
  ])
  return fixture
}

async function save(fixture: CompanyLedgerFixture, resources: ReadonlyArray<CompanyResourceDraft>) {
  const refused = await fixture.write(recordedAt, resources)
  if (refused !== null) {
    throw refused
  }
}

function directory(fixture: CompanyLedgerFixture, now: string) {
  return new CompanyEmployeeDirectory(fixture.context(now))
}

test("在籍と退職は、会社の営業日の境目で切り替わる", async () => {
  const fixture = await company()
  expect(await directory(fixture, "2026-09-30T14:59:59Z").findByCode("E001")).toMatchObject({
    id: employeeId,
    employment: { id: employmentId, status: "ACTIVE" },
  })
  expect(await directory(fixture, "2026-09-30T15:00:00Z").findByCode("E001")).toMatchObject({
    employment: { id: employmentId, status: "TERMINATED" },
  })
  expect(await directory(fixture, "2025-12-31T00:00:00Z").findByCode("E001")).toBeNull()
})

test("一括の参照は重複を除き、指定した日を使い、居ない人を含めない", async () => {
  const fixture = await company((f) => person(f, "2", "Another Person", "E002"))
  const ids = Array.from({ length: 200 }, (_, index) =>
    WorkforceIdValue.restore("employee", testDerivedId("employee", index)),
  )
  const reader = new CompanyEmployeeDirectory(createContext(fixture.database))
  const found = await reader.findForEmployeeIds(
    [
      ...ids,
      employeeId,
      employeeId,
      WorkforceIdValue.restore("employee", testLiteralId("employee:2")),
    ],
    CalendarDateValue.restore("2026-09-01"),
  )
  expect(found).toHaveLength(2)
  expect(found).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: employeeId, officialName: "見本 花子" }),
      expect.objectContaining({ employeeCode: "E002", employment: null }),
    ]),
  )
  expect(await directory(fixture, recordedAt).findForEmployeeIds([])).toEqual([])
})

test("アカウントからの参照は、その日に結び付く従業員だけを返す", async () => {
  const other = new AccountIdValue({ value: testAccountId("account:other") }).value
  const fixture = await company((f) => [
    ...person(f, "2", "Another Person", "E002"),
    f.record("organization-unit", unitId, {
      organizationUnitId: unitId,
      code: "UNIT",
      officialName: "Example Unit",
      kind: "COMPANY",
      parentOrganizationUnitId: null,
    }),
    f.record(
      "assignment",
      testLiteralId("assignment:1"),
      { employeeId, employmentId, organizationUnitId: unitId, assignmentType: "PRIMARY" },
      { to: "2026-10-01" },
    ),
  ])
  await fixture.database
    .prepare(
      "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?1, 'active', 0, 0, 0)",
    )
    .bind(accountId)
    .run()
  await save(fixture, [
    fixture.record(
      "account-employee-link",
      "link:1",
      { accountId, employeeId },
      { from: "2026-02-01" },
    ),
  ])

  const accounts = [
    accountId,
    accountId,
    other,
    ...Array.from(
      { length: 200 },
      (_, index) => new AccountIdValue({ value: testDerivedId("account", index) }).value,
    ),
  ]
  expect(await directory(fixture, "2026-01-31T00:00:00Z").findForAccountIds(accounts)).toEqual([])
  expect(
    await directory(fixture, "2026-09-30T14:59:59Z").findForAccountIds(accounts),
  ).toMatchObject([
    {
      accountId,
      employee: {
        employment: { status: "ACTIVE" },
        primaryAssignment: { organizationUnitName: "Example Unit" },
      },
    },
  ])
  expect(
    await directory(fixture, "2026-09-30T15:00:00Z").findForAccountIds(accounts),
  ).toMatchObject([
    { accountId, employee: { employment: { status: "TERMINATED" }, primaryAssignment: null } },
  ])
})

test("一覧は状態で絞り、氏名と番号の検索は表記の揺れを同じとみなし、件数をページに関わらず返す", async () => {
  const fixture = await company((f) => [
    ...person(f, "2", "ミホン 次郎", "E002"),
    ...person(f, "3", "別の人", "X-MIHON"),
  ])
  const reader = directory(fixture, "2026-09-01T00:00:00Z")
  expect(await reader.list({ ...page, status: "active" })).toMatchObject({
    total: 1,
    employees: [{ id: employeeId }],
  })
  expect(await reader.list({ ...page, status: "retired" })).toEqual({ total: 0, employees: [] })
  expect(await reader.list({ ...page, limit: 1, offset: 1 })).toMatchObject({
    total: 3,
    employees: [{ employeeCode: "E002" }],
  })
  for (const offset of [3, 10_001]) {
    expect(await reader.list({ ...page, offset })).toEqual({ total: 3, employees: [] })
  }
  expect(await reader.list({ ...page, query: "みほん" })).toMatchObject({
    total: 1,
    employees: [{ officialName: "ミホン 次郎" }],
  })
  expect(await reader.list({ ...page, query: "見本花" })).toMatchObject({ total: 1 })
  expect(await reader.list({ ...page, query: "x-mihon" })).toMatchObject({
    total: 1,
    employees: [{ officialName: "別の人" }],
  })
})

test("休職、再雇用、氏名の変更は、予約した日から効く", async () => {
  const again = testLiteralId("employment:again")
  const fixture = await company((f) => [
    f.record(
      "employment",
      again,
      { employeeId, status: "ACTIVE", employmentType: "PART_TIME" },
      { from: "2026-12-01" },
    ),
  ])
  await save(fixture, [
    fixture.record(
      "employment",
      employmentId,
      { employeeId, status: "ON_LEAVE", employmentType: "FULL_TIME" },
      { revision: 2, from: "2026-09-01", to: "2026-10-01" },
    ),
    fixture.record(
      "person",
      "person:1",
      { officialName: "見本 桜", email: null, phone: null },
      { revision: 2, from: "2026-07-01" },
    ),
  ])

  const read = (now: string) => directory(fixture, now).findById(employeeId)
  expect(await read("2026-06-30T14:59:59Z")).toMatchObject({ officialName: "見本 花子" })
  expect(await read("2026-06-30T15:00:00Z")).toMatchObject({ officialName: "見本 桜" })
  expect(await read("2026-08-31T14:59:59Z")).toMatchObject({ employment: { status: "ACTIVE" } })
  expect(await read("2026-08-31T15:00:00Z")).toMatchObject({ employment: { status: "ON_LEAVE" } })
  expect(await read("2026-11-01T00:00:00Z")).toMatchObject({
    employment: { id: employmentId, status: "TERMINATED" },
  })
  expect(await read("2026-12-01T00:00:00Z")).toMatchObject({
    employment: { id: again, status: "ACTIVE" },
  })
})

test("取り消した雇用は、前の版の値へ戻さない", async () => {
  const fixture = await company()
  await save(fixture, [employment(fixture, { revision: 2, state: "void" })])
  expect(await directory(fixture, "2026-09-01T00:00:00Z").findByCode("E001")).toMatchObject({
    employment: null,
  })
})

test("取り込んだ古い記録に決まりの外の雇用形態があっても、一覧を返す", async () => {
  const fixture = await company()
  await storeLedgerVersions(fixture.database, [
    ...person(fixture, "2", "Imported Person", "E002"),
    fixture.record("employment", testLiteralId("employment:2"), {
      employeeId: testLiteralId("employee:2"),
      status: "ACTIVE",
      employmentType: "UNKNOWN",
    }),
  ])
  expect(
    await directory(fixture, "2026-09-01T00:00:00Z").list({ ...page, status: "active" }),
  ).toMatchObject({ total: 2, employees: [{ employeeCode: "E001" }, { employeeCode: "E002" }] })
})

test("会社の時間帯が分からなければ、DBを読まずに拒否する", async () => {
  const fixture = await CompanyLedgerFixture.create()
  const prepare = vi.spyOn(fixture.database, "prepare")
  try {
    for (const timeZone of [undefined, "Invalid/Zone"]) {
      const reader = new CompanyEmployeeDirectory(
        createContext({ env: { DB: fixture.database, COMPANY_TIME_ZONE: timeZone } }),
      )
      expect(await reader.findByCode("E001")).toBeInstanceOf(Error)
    }
    expect(prepare).not.toHaveBeenCalled()
  } finally {
    prepare.mockRestore()
  }
})

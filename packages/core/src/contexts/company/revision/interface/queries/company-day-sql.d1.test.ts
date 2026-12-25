import { CompanyLedgerFixture } from "@open-base/core/company/revision/test/company-ledger-fixture.test-support"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { RefreshCompanyToday } from "@open-base/core/company/revision/interface/operations/refresh-company-today"
import { ReadCompanyDay } from "@open-base/core/company/revision/interface/queries/read-company-day"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { storeLedgerVersions } from "@tests/company/store-ledger-versions.test-support"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { sql } from "drizzle-orm"
import { expect, test } from "vitest"

const root = testLiteralId("unit:root")
const sales = testLiteralId("unit:sales")
const support = testLiteralId("unit:support")
const lead = testLiteralId("employee:lead")
const member = testLiteralId("employee:member")
const leadWork = testLiteralId("employment:lead")
const memberWork = testLiteralId("employment:member")

const tables = {
  day_employees: "id",
  day_units: "id",
  day_assignments: "employee_id, unit_id, type",
  day_reporting_lines: "employee_id, unit_id, manager_employee_id",
  day_external_accounts: "id",
  day_unit_managers: "unit_id, employee_id",
}

/** 会社の一日の状態を、照会と同じ道で全て読む。 */
async function day(fixture: CompanyLedgerFixture, now: string) {
  const state: Record<string, ReadonlyArray<Record<string, unknown>>> = {}
  for (const [table, order] of Object.entries(tables)) {
    const rows = await new ReadCompanyDay(fixture.context(now)).execute<Record<string, unknown>>({
      selection: sql.raw(`SELECT * FROM ${table} ORDER BY ${order}`),
    })
    if (rows instanceof Error) {
      throw rows
    }
    state[table] = rows
  }
  return state
}

async function projectedOn(fixture: CompanyLedgerFixture) {
  return fixture.database
    .prepare("SELECT projected_on FROM company_organizations")
    .first<string>("projected_on")
}

/** 今日の表から読んだ状態が、台帳から読んだ状態と、台帳から作り直した表のどちらとも同じかを確かめる。 */
async function expectProjected(fixture: CompanyLedgerFixture, now: string) {
  const today = CalendarDateValue.restore(now.slice(0, 10))
  expect(await projectedOn(fixture)).toBe(today)
  const projected = await day(fixture, now)

  await fixture.database.prepare("UPDATE company_organizations SET projected_on = NULL").run()
  expect(await day(fixture, now)).toEqual(projected)

  const refresh = new RefreshCompanyToday(fixture.context(now))
  expect(await refresh.execute({ businessDate: today })).toBe(true)
  expect(await day(fixture, now)).toEqual(projected)
  expect(await refresh.execute({ businessDate: today })).toBe(false)
  return projected
}

async function save(
  fixture: CompanyLedgerFixture,
  now: string,
  resources: ReadonlyArray<CompanyResourceDraft>,
) {
  const refused = await fixture.write(now, resources)
  if (refused !== null) {
    throw refused
  }
}

function unit(
  fixture: CompanyLedgerFixture,
  id: string,
  code: string,
  options: Parameters<CompanyLedgerFixture["record"]>[3] = {},
) {
  return fixture.record(
    "organization-unit",
    id,
    {
      organizationUnitId: id,
      code,
      officialName: `Unit ${code}`,
      kind: id === root ? "COMPANY" : "DEPARTMENT",
      parentOrganizationUnitId: id === root ? null : root,
    },
    options,
  )
}

const start = "2026-04-01T00:00:00Z"

/** 二つの部署と、上長と部下の二人がいる会社。 */
async function company() {
  const fixture = await CompanyLedgerFixture.create()
  await save(fixture, start, [
    unit(fixture, root, "COMPANY"),
    unit(fixture, sales, "SALES"),
    unit(fixture, support, "SUPPORT"),
    ...[
      { id: lead, employment: leadWork, code: "E001", name: "Lead" },
      { id: member, employment: memberWork, code: "E002", name: "Member" },
    ].flatMap((person) => [
      fixture.record("person", `person:${person.code}`, {
        officialName: person.name,
        email: `${person.name.toLowerCase()}@example.com`,
        phone: null,
      }),
      fixture.record("employee", person.id, {
        personId: `person:${person.code}`,
        employeeCode: person.code,
      }),
      fixture.record("employment", person.employment, {
        employeeId: person.id,
        status: "ACTIVE",
        employmentType: "FULL_TIME",
      }),
      fixture.record("assignment", testLiteralId(`assignment:${person.code}`), {
        employeeId: person.id,
        employmentId: person.employment,
        organizationUnitId: sales,
        assignmentType: "PRIMARY",
        positionTitle: "Staff",
      }),
    ]),
    fixture.record("reporting-relation", "reporting:member", {
      employeeId: member,
      managerEmployeeId: lead,
      organizationUnitId: sales,
    }),
    fixture.record("person-external-account", "external:member", {
      personId: "person:E002",
      provider: "chat",
      subject: "U-0002",
      workspace: "main",
      handle: "member",
      displayName: null,
      url: null,
    }),
  ])
  return fixture
}

test("変更のたびに今日の表を直し、台帳から作り直した表と同じになる", async () => {
  const fixture = await company()
  const hired = await expectProjected(fixture, start)
  expect(hired).toMatchObject({
    day_employees: expect.arrayContaining([
      expect.objectContaining({
        id: lead,
        code: "E001",
        status: "active",
        employment_id: leadWork,
      }),
      expect.objectContaining({ id: member, name: "Member", email: "member@example.com" }),
    ]),
    day_assignments: expect.arrayContaining([
      { employee_id: member, unit_id: sales, type: "primary", position: "Staff" },
    ]),
    day_reporting_lines: [{ employee_id: member, unit_id: sales, manager_employee_id: lead }],
    day_external_accounts: [expect.objectContaining({ employee_id: member, subject: "U-0002" })],
  })

  // 部署のコードの入れ替えは、一意の索引に当たらない。
  await save(fixture, start, [
    unit(fixture, sales, "SUPPORT", { revision: 2 }),
    unit(fixture, support, "SALES", { revision: 2 }),
  ])
  expect((await expectProjected(fixture, start)).day_units).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: sales, code: "SUPPORT" }),
      expect.objectContaining({ id: support, code: "SALES" }),
    ]),
  )

  // 休職は残り、上長の交代と氏名の変更は関わる人の行だけを直す。
  await save(fixture, start, [
    fixture.record(
      "employment",
      memberWork,
      { employeeId: member, status: "ON_LEAVE", employmentType: "FULL_TIME" },
      { revision: 2, from: "2026-04-01" },
    ),
    fixture.record(
      "person",
      "person:E002",
      { officialName: "Renamed", email: null, phone: null },
      { revision: 2, from: "2026-04-01" },
    ),
    fixture.record(
      "reporting-relation",
      "reporting:member",
      { employeeId: member, managerEmployeeId: lead, organizationUnitId: sales },
      { revision: 2, state: "void" },
    ),
  ])
  const changed = await expectProjected(fixture, start)
  expect(changed.day_employees).toContainEqual(
    expect.objectContaining({ id: member, name: "Renamed", status: "leave" }),
  )
  expect(changed.day_reporting_lines).toEqual([])
})

test("日付が変わった直後は台帳から読み、定期の処理の後は同じ答えを今日の表から読む", async () => {
  const fixture = await company()
  await save(fixture, start, [
    fixture.record(
      "employment",
      memberWork,
      { employeeId: member, status: "ACTIVE", employmentType: "FULL_TIME" },
      { revision: 2, to: "2026-04-02" },
    ),
    fixture.record(
      "assignment",
      testLiteralId("assignment:E002"),
      {
        employeeId: member,
        employmentId: memberWork,
        organizationUnitId: sales,
        assignmentType: "PRIMARY",
        positionTitle: "Staff",
      },
      { revision: 2, to: "2026-04-02" },
    ),
    fixture.record(
      "reporting-relation",
      "reporting:member",
      { employeeId: member, managerEmployeeId: lead, organizationUnitId: sales },
      { revision: 2, to: "2026-04-02" },
    ),
  ])
  expect((await day(fixture, start)).day_employees).toContainEqual(
    expect.objectContaining({ id: member, status: "active" }),
  )

  const next = "2026-04-02T00:00:00Z"
  const stale = await day(fixture, next)
  expect(await projectedOn(fixture)).toBe("2026-04-01")
  expect(stale.day_employees).toContainEqual(
    expect.objectContaining({ id: member, status: "retired", employment_id: memberWork }),
  )
  expect(stale.day_assignments).toHaveLength(1)
  expect(stale.day_reporting_lines).toEqual([])

  await new RefreshCompanyToday(fixture.context(next)).execute({
    businessDate: CalendarDateValue.restore("2026-04-02"),
  })
  expect(await expectProjected(fixture, next)).toEqual(stale)
})

test("取り消した従業員と部署の行は消さずに外し、チームの行には触れない", async () => {
  const fixture = await company()
  await fixture.database
    .prepare(
      "INSERT INTO company_units (id, code, name, kind, parent_id, membership) VALUES ('team', 'TEAM', 'Team', 'TEAM', ?1, 'chosen')",
    )
    .bind(support)
    .run()
  await save(fixture, start, [
    fixture.record("person", "person:E003", { officialName: "Mistake", email: null, phone: null }),
    fixture.record("employee", testLiteralId("employee:mistake"), {
      personId: "person:E003",
      employeeCode: "E003",
    }),
  ])
  await save(fixture, start, [
    fixture.record(
      "employee",
      testLiteralId("employee:mistake"),
      { personId: "person:E003", employeeCode: "E003" },
      { revision: 2, state: "void" },
    ),
    unit(fixture, support, "SUPPORT", { revision: 2, state: "void" }),
  ])

  expect(
    await fixture.database
      .prepare("SELECT code, status, removed_at FROM company_employees WHERE id = ?1")
      .bind(testLiteralId("employee:mistake"))
      .first(),
  ).toEqual({ code: null, status: "inactive", removed_at: "2026-04-01" })
  const rows = await fixture.database
    .prepare("SELECT code, parent_id, archived_at FROM company_units ORDER BY code")
    .all()
  expect(rows.results).toEqual([
    { code: "COMPANY", parent_id: null, archived_at: null },
    { code: "SALES", parent_id: root, archived_at: null },
    { code: "SUPPORT", parent_id: root, archived_at: "2026-04-01" },
    { code: "TEAM", parent_id: support, archived_at: null },
  ])
  const state = await expectProjected(fixture, start)
  expect(state.day_employees).toHaveLength(2)
  expect(state.day_units?.map((row) => row.code).toSorted()).toEqual(["COMPANY", "SALES"])
})

test("途中から取り消した雇用は退職として残り、始まる日から取り消した雇用は残らない", async () => {
  const fixture = await CompanyLedgerFixture.create()
  const attributes = { status: "ACTIVE", employmentType: "FULL_TIME" }
  await save(fixture, start, [
    fixture.record("person", "person:a", { officialName: "Person A" }),
    ...[lead, member].map((id) => fixture.record("employee", id, { personId: "person:a" })),
    fixture.record("employment", leadWork, { employeeId: lead, ...attributes }),
    fixture.record("employment", memberWork, { employeeId: member, ...attributes }),
  ])
  await save(fixture, start, [
    fixture.record(
      "employment",
      leadWork,
      { employeeId: lead, ...attributes },
      { revision: 2, state: "void", from: "2026-04-01" },
    ),
    fixture.record(
      "employment",
      memberWork,
      { employeeId: member, ...attributes },
      { revision: 2, state: "void" },
    ),
  ])

  expect((await expectProjected(fixture, start)).day_employees).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: lead, status: "retired", employment_id: leadWork }),
      expect.objectContaining({ id: member, status: "inactive", employment_id: null }),
    ]),
  )
})

test("続いている社員番号を別の人に付ける変更は断り、空いた番号は付けられる", async () => {
  const fixture = await company()
  const recoded = (id: string, person: string, code: string, revision: number) =>
    fixture.record("employee", id, { personId: person, employeeCode: code }, { revision })

  expect(await fixture.write(start, [recoded(member, "person:E002", "E001", 2)])).toMatchObject({
    code: "period_overlap",
  })
  await save(fixture, start, [
    recoded(lead, "person:E001", "E002", 2),
    recoded(member, "person:E002", "E001", 2),
  ])
  expect((await expectProjected(fixture, start)).day_employees).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: lead, code: "E002" }),
      expect.objectContaining({ id: member, code: "E001" }),
    ]),
  )
})

test("取り込んだ古い記録に決まりの外の値や重なりがあっても、読み取りと変更を止めない", async () => {
  const fixture = await company()
  const legacy = testLiteralId("employee:legacy")
  await storeLedgerVersions(fixture.database, [
    fixture.record("person", "person:legacy", { officialName: "Legacy" }),
    // 社員番号が、既にいる人と重なっている。
    fixture.record("employee", legacy, { personId: "person:legacy", employeeCode: "E001" }),
    fixture.record("employment", testLiteralId("employment:legacy"), {
      employeeId: legacy,
      status: "ACTIVE",
      employmentType: "UNKNOWN",
    }),
    // 主務が二つある。
    ...[sales, support].map((organizationUnitId) =>
      fixture.record("assignment", testLiteralId(`assignment:legacy:${organizationUnitId}`), {
        employeeId: legacy,
        employmentId: testLiteralId("employment:legacy"),
        organizationUnitId,
        assignmentType: "PRIMARY",
      }),
    ),
  ])

  const read = await day(fixture, start)
  expect(read.day_employees).toHaveLength(3)
  expect(read.day_employees?.filter((employee) => employee.code === "E001")).toHaveLength(1)
  expect(read.day_assignments?.filter((row) => row.employee_id === legacy)).toHaveLength(1)

  await save(fixture, start, [
    fixture.record(
      "person",
      "person:legacy",
      { officialName: "Legacy Renamed", email: null, phone: null },
      { revision: 2, from: "2026-04-01" },
    ),
  ])
  expect((await expectProjected(fixture, start)).day_employees).toContainEqual(
    expect.objectContaining({ id: legacy, name: "Legacy Renamed", status: "active" }),
  )
})

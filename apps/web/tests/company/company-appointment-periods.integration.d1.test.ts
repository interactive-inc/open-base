import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createCompanyAppointmentTestContext } from "@tests/company/company-appointment.test-support"
import { createCompanyAuthorityEmploymentTestContext } from "@tests/company/company-authority-employment.test-support"
import { testDerivedId } from "@tests/system/system-test-id.test-support"

const applied = { status: 201, code: null }
const refused = { status: 422, code: "period_overlap" }

test("終了日を付けた前任の翌日から、同じ役職に後任を登録できる", async () => {
  const f = await createCompanyAppointmentTestContext()

  expect(await f.write([f.office("office:first", f.first)])).toEqual(applied)
  expect(
    await f.write([f.office("office:first", f.first, { revision: 2, effectiveTo: "2026-01-01" })]),
  ).toEqual(applied)
  expect(
    await f.write([f.office("office:second", f.second, { effectiveFrom: "2026-01-01" })]),
  ).toEqual(applied)

  expect(await f.read("office-assignment", "2025-12-31")).toEqual(["office:first"])
  expect(await f.read("office-assignment", "2026-01-01")).toEqual(["office:second"])
})

test("前任の終了と後任の就任を、一度の変更で登録できる", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.office("office:first", f.first)]))
  expect(
    await f.write([
      f.office("office:first", f.first, { revision: 2, effectiveTo: "2026-01-01" }),
      f.office("office:second", f.second, { effectiveFrom: "2026-01-01" }),
    ]),
  ).toEqual(applied)
})

test("任期が一日でも重なる就任は、理由の分かる失敗にして何も保存しない", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.office("office:first", f.first, { effectiveTo: "2026-01-01" })]))
  const revision = await f.companyRevision()

  expect(
    await f.write([f.office("office:second", f.second, { effectiveFrom: "2025-12-31" })]),
  ).toEqual(refused)
  expect(
    await f.write([
      f.office("office:second", f.second, { effectiveFrom: "2026-01-01" }),
      f.office("office:third", f.first, { effectiveFrom: "2026-06-01" }),
    ]),
  ).toEqual(refused)
  expect(await f.companyRevision()).toBe(revision)
})

test("取り消した就任の過去の任期と重なる就任を断り、取消の日からの就任は受け付ける", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.office("office:first", f.first)]))
  await f.applied(
    f.write([
      f.office("office:first", f.first, {
        revision: 2,
        state: "void",
        effectiveFrom: "2026-01-01",
      }),
    ]),
  )

  expect(
    await f.write([f.office("office:second", f.second, { effectiveFrom: "2025-06-01" })]),
  ).toEqual(refused)
  expect(
    await f.write([f.office("office:second", f.second, { effectiveFrom: "2026-01-01" })]),
  ).toEqual(applied)
})

test("過去の任期を延ばして後任と重ねる変更を断る", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.office("office:first", f.first, { effectiveTo: "2026-01-01" })]))
  await f.applied(f.write([f.office("office:second", f.second, { effectiveFrom: "2026-01-01" })]))

  expect(
    await f.write([f.office("office:first", f.first, { revision: 2, effectiveTo: "2026-02-01" })]),
  ).toEqual(refused)
})

test("後任が退いた後、同じ人を同じ役職に再任できる", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.office("office:first", f.first, { effectiveTo: "2026-01-01" })]))
  await f.applied(
    f.write([
      f.office("office:second", f.second, {
        effectiveFrom: "2026-01-01",
        effectiveTo: "2026-04-01",
      }),
    ]),
  )

  expect(
    await f.write([
      f.office("office:first", f.first, { revision: 2, effectiveFrom: "2026-03-31" }),
    ]),
  ).toEqual(refused)
  expect(
    await f.write([
      f.office("office:first", f.first, { revision: 2, effectiveFrom: "2026-04-01" }),
    ]),
  ).toEqual(applied)
  expect(await f.read("office-assignment", "2025-12-31")).toEqual(["office:first"])
  expect(await f.read("office-assignment", "2026-03-31")).toEqual(["office:second"])
  expect(await f.read("office-assignment", "2026-04-01")).toEqual(["office:first"])
})

test("訂正で外れた任期は、同じ役職の就任を妨げない", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.office("office:first", f.first)]))
  await f.applied(
    f.write(
      [f.office("office:first", f.first, { revision: 2, effectiveFrom: "2025-05-01" })],
      [{ type: "office-assignment", id: "office:first", revision: 2, correctsRevision: 1 }],
    ),
  )

  expect(
    await f.write([f.office("office:second", f.second, { effectiveTo: "2025-05-02" })]),
  ).toEqual(refused)
  expect(
    await f.write([f.office("office:second", f.second, { effectiveTo: "2025-05-01" })]),
  ).toEqual(applied)
})

test("合議体の構成員を、終えた後に別の記録で再任でき、任期の重なりは断る", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.seat("seat:first", f.first), f.seat("seat:second", f.second)]))
  await f.applied(
    f.write([f.seat("seat:first", f.first, { revision: 2, effectiveTo: "2026-01-01" })]),
  )

  expect(await f.write([f.seat("seat:again", f.first, { effectiveFrom: "2025-12-31" })])).toEqual(
    refused,
  )
  expect(await f.write([f.seat("seat:again", f.first, { effectiveFrom: "2026-01-01" })])).toEqual(
    applied,
  )
  expect(await f.read("collective-body-membership", "2025-12-31")).toEqual([
    "seat:first",
    "seat:second",
  ])
  expect(await f.read("collective-body-membership", "2026-01-01")).toEqual([
    "seat:again",
    "seat:second",
  ])
})

test("取り消した構成員の過去の任期と重なる再任を断る", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.seat("seat:first", f.first)]))
  await f.applied(
    f.write([
      f.seat("seat:first", f.first, { revision: 2, state: "void", effectiveFrom: "2026-01-01" }),
    ]),
  )

  expect(await f.write([f.seat("seat:again", f.first, { effectiveFrom: "2025-06-01" })])).toEqual(
    refused,
  )
})

test("取消を予約した記録の前の期間を直した後も、取消の日からの任期を登録できる", async () => {
  const f = await createCompanyAppointmentTestContext()

  await f.applied(f.write([f.seat("seat:first", f.first)]))
  await f.applied(
    f.write([
      f.seat("seat:first", f.first, { revision: 2, state: "void", effectiveFrom: "2026-01-01" }),
    ]),
  )
  await f.applied(f.write([f.seat("seat:first", f.first, { revision: 3 })]))

  expect(await f.write([f.seat("seat:again", f.first, { effectiveFrom: "2026-01-01" })])).toEqual(
    applied,
  )
})

test("同じ役職への二つの就任が同時に届いても、片方だけを保存する", async () => {
  const f = await createCompanyAppointmentTestContext()

  const results = await Promise.all([
    f.write([f.office("office:first", f.first)]),
    f.write([f.office("office:second", f.second)]),
  ])

  expect(results.map((result) => result.status).toSorted((left, right) => left - right)).toEqual([
    201, 409,
  ])
  expect(await f.read("office-assignment", "2025-01-01")).toHaveLength(1)
})

test("退職日の訂正で任期が後任と重なるときは、発令を保存しない", async () => {
  const f = await createCompanyAuthorityEmploymentTestContext("office-assignment")
  const successor = f.people[1]

  if (successor === undefined) {
    throw new Error("successor fixture is missing")
  }

  const employmentId = await f.database
    .prepare("SELECT employment_id FROM company_employees WHERE id = ?")
    .bind(successor.employeeId)
    .first<string>("employment_id")

  if (employmentId === null) {
    throw new Error("employment fixture is missing")
  }

  const retired = await f.personnel(
    {
      kind: "retired",
      employeeCode: "EMPLOYEE-001",
      retirementOn: CalendarDateValue.restore("2030-06-30"),
    },
    "appointment:retire",
  )

  if (retired instanceof Error) {
    throw retired
  }

  const saved = await f.write(
    [
      {
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "office-assignment",
        id: "appointment:successor",
        revision: 1,
        state: "active",
        effectiveFrom: "2030-07-01",
        effectiveTo: null,
        attributes: {
          employeeId: successor.employeeId,
          employmentId,
          organizationalOfficeId: "office:authority-test",
        },
      },
    ],
    await f.companyRevision(),
    "appointment:successor",
  )

  expect(Number(saved.status)).toBe(201)

  const correct = (retirementOn: string, key: string) =>
    f.personnel(
      {
        kind: "corrected",
        correctsActionId: retired.action.id,
        eventOn: CalendarDateValue.restore("2030-06-01"),
        reason: "Confirm corrected retirement date",
        replacementAction: {
          kind: "retired",
          employeeCode: "EMPLOYEE-001",
          retirementOn: CalendarDateValue.restore(retirementOn),
        },
      },
      key,
    )

  const before = await f.persisted()

  expect(await correct("2030-07-31", "appointment:overlap")).toMatchObject({
    code: "personnel_action_invalid_transition",
  })
  expect(await f.persisted()).toEqual(before)
  expect(await correct("2030-05-31", "appointment:earlier")).toMatchObject({ replayed: false })
})

test("決裁資格を持つ人の配属の役職名を、途中の日から変えられる", async () => {
  const f = await createCompanyAppointmentTestContext()

  const assignment = (positionTitle: string) => ({
    employeeId: f.first.employeeId,
    employmentId: f.first.employmentId,
    organizationUnitId: f.organizationUnitId,
    assignmentType: "PRIMARY",
    positionTitle,
  })
  const id = testDerivedId("assignment", "first")

  await f.applied(f.write([f.record("assignment", id, assignment("Coordinator"))]))
  await f.applied(
    f.write([
      f.record("organizational-authority", "authority:first", {
        employeeId: f.first.employeeId,
        employmentId: f.first.employmentId,
        scopeType: "organization-unit",
        scopeId: f.organizationUnitId,
        authority: "WORK_REVIEW",
      }),
    ]),
  )

  expect(
    await f.write([
      f.record("assignment", id, assignment("Manager"), {
        revision: 2,
        effectiveFrom: "2025-06-01",
      }),
    ]),
  ).toEqual(applied)
  expect(await f.read("organizational-authority", "2025-06-01")).toEqual(["authority:first"])
})

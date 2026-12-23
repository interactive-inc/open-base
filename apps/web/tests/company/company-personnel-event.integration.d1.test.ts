import { createContext } from "@open-base/core/lib/database/create-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { expect, test } from "vitest"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { CompanyPersonnelEventRepository } from "@open-base/core/company/personnel/infrastructure/repositories/company-personnel-event.repository"
import { CompanyPersonnelEventEntity } from "@open-base/core/company/personnel/domain/entities/company-personnel-event.entity"

async function findEvent(events: CompanyPersonnelEventRepository, id: string) {
  const listed = await events.list({ after: 0, limit: 100, recordedSince: 0 })
  if (listed instanceof Error) {
    throw listed
  }
  const event = listed.find((candidate) => candidate.id === id)
  if (event === undefined) {
    throw new Error("personnel event missing")
  }
  return event
}

test("退職日までは在籍し、翌日から雇用終了の効果を解決する", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.assignEmployeeCode()
  const retired = await f.personnel(
    {
      kind: "retired",
      employeeCode: "EMPLOYEE-001",
      retirementOn: CalendarDateValue.restore("2030-06-30"),
    },
    "event:retire",
  )
  if (retired instanceof Error) {
    throw retired
  }
  const events = new CompanyPersonnelEventRepository(createContext(f.database))
  const event = await findEvent(events, retired.action.id)
  expect(event.correctedByActionId).toBeNull()
  expect(event.employmentEffect()).toEqual({
    kind: "retired",
    eventOn: "2030-06-30",
    effectiveOn: "2030-07-01",
  })
})

test("訂正日と訂正後の退職日を区別し、元の発令に訂正した発令を結び付ける", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.assignEmployeeCode()
  const retired = await f.personnel(
    {
      kind: "retired",
      employeeCode: "EMPLOYEE-001",
      retirementOn: CalendarDateValue.restore("2030-06-30"),
    },
    "event:original",
  )
  if (retired instanceof Error) {
    throw retired
  }
  const corrected = await f.personnel(
    {
      kind: "corrected",
      eventOn: CalendarDateValue.restore("2030-06-01"),
      correctsActionId: retired.action.id,
      reason: "Correct retirement date",
      replacementAction: {
        kind: "retired",
        employeeCode: "EMPLOYEE-001",
        retirementOn: CalendarDateValue.restore("2030-07-31"),
      },
    },
    "event:correction",
  )
  if (corrected instanceof Error) {
    throw corrected
  }
  expect(corrected.action.summary).toMatchObject({
    eventOn: CalendarDateValue.restore("2030-06-01"),
    replacementEventOn: "2030-07-31",
  })
  const events = new CompanyPersonnelEventRepository(createContext(f.database))
  expect((await findEvent(events, retired.action.id)).correctedByActionId).toBe(corrected.action.id)
  const correction = await findEvent(events, corrected.action.id)
  expect(correction.correctsActionId).toBe(retired.action.id)
  expect(correction.employmentEffect()).toEqual({
    kind: "retired",
    eventOn: "2030-07-31",
    effectiveOn: "2030-08-01",
  })
})

test("同じ退職日への訂正でも、雇用の終わりと公開履歴が一致したまま残る", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.assignEmployeeCode()
  const replacementAction = {
    kind: "retired" as const,
    employeeCode: "EMPLOYEE-001",
    retirementOn: CalendarDateValue.restore("2030-06-30"),
  }
  const retired = await f.personnel(replacementAction, "event:same-original")
  if (retired instanceof Error) {
    throw retired
  }
  const employment = () =>
    f.database
      .prepare(
        `SELECT employment.status, employment.termination_date, period.ends_on, period.is_void
        FROM company_employments AS employment
        JOIN company_employment_period_versions AS period ON period.period_id = employment.id
        WHERE employment.employee_id = ?1
        ORDER BY period.revision DESC LIMIT 1`,
      )
      .bind(f.people[0]!.employeeId)
      .first()
  const before = await employment()
  expect(before).toEqual({
    status: "TERMINATED",
    termination_date: "2030-06-30",
    ends_on: "2030-07-01",
    is_void: 0,
  })
  expect(
    await f.personnel(
      {
        kind: "corrected",
        eventOn: CalendarDateValue.restore("2030-06-01"),
        correctsActionId: retired.action.id,
        reason: "Correct the evidence only",
        replacementAction,
      },
      "event:same-correction",
    ),
  ).toMatchObject({ replayed: false })
  expect(await employment()).toEqual(before)
})

test("退職後の再入社は、再入社日から雇用開始の効果を解決する", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.assignEmployeeCode()
  const retired = await f.personnel(
    {
      kind: "retired",
      employeeCode: "EMPLOYEE-001",
      retirementOn: CalendarDateValue.restore("2030-06-30"),
    },
    "event:exit",
  )
  if (retired instanceof Error) {
    throw retired
  }
  const events = new CompanyPersonnelEventRepository(createContext(f.database))
  const rehire = await f.personnel(
    {
      kind: "rehire",
      employeeCode: "EMPLOYEE-001",
      eventOn: CalendarDateValue.restore("2030-09-01"),
      employmentType: "FULL_TIME",
    },
    "event:rehire",
  )
  if (rehire instanceof Error) {
    throw rehire
  }
  expect((await findEvent(events, rehire.action.id)).employmentEffect()).toEqual({
    kind: "rehire",
    eventOn: "2030-09-01",
    effectiveOn: "2030-09-01",
  })
})

test("発効日の欠けた過去の訂正を、訂正記録日から推測しない", () => {
  const event = CompanyPersonnelEventEntity.create({
    sequence: 1,
    id: "action:correction",
    employeeId: "b4b9edaa-1e08-46d5-b0bc-1798cc369fd1",
    kind: "corrected",
    eventOn: CalendarDateValue.restore("2030-06-01"),
    recordedAt: 1,
    fingerprint: "a".repeat(64),
    correctsActionId: "action:original",
    correctedByActionId: null,
    summary: {
      kind: "corrected",
      eventOn: CalendarDateValue.restore("2030-06-01"),
      correctsActionId: "action:original",
      replacementKind: "retired",
    },
  })
  if (event instanceof Error) {
    throw event
  }
  expect(event.employmentEffect()).toBeInstanceOf(Error)
})

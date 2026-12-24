import { expect, test } from "vitest"
import { CompanyEmploymentDependentChangeValue } from "@open-base/core/company/employment/domain/values/company-employment-dependent-change.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"

const employeeId = WorkforceIdValue.restoreOpaque("employee", "employee:one")
const employmentId = WorkforceIdValue.restoreOpaque("employment", "employment:one")

function schedule(
  endsOn: string | null = "2030-07-01",
  assignmentEndsOn = endsOn,
): LifecycleSchedule {
  const period = {
    periodId: "period:one",
    revision: 1,
    startsOn: "2030-01-01",
    endsOn,
    isVoid: false,
    recordedByActionId: "action:one",
    recordedAt: 1,
  }
  return {
    employments: [{ ...period, employeeId, employmentId }],
    assignments: [
      {
        ...period,
        endsOn: assignmentEndsOn,
        employeeId,
        employmentPeriodId: employmentId,
        organizationUnitId: WorkforceIdValue.restoreOpaque(
          "organization_unit",
          "0190005f-0000-7000-8000-c9ae95875c9c",
        ),
        departmentCode: "TEAM",
        assignmentType: "primary",
        positionTitle: null,
        managerEmployeeId: null,
      },
    ],
    statuses: [],
    responsibilities: [],
  }
}

function version(
  revision: number,
  start = "2030-03-01",
  holder = employeeId,
  type: "office-assignment" | "organizational-authority" = "office-assignment",
) {
  const resource = ResourceRevisionValue.create({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type,
    id: "appointment:one",
    revision,
    state: "active",
    effectiveFrom: CalendarDateValue.restore(start),
    effectiveTo: null,
    attributes:
      type === "office-assignment"
        ? { employeeId: holder, employmentId, organizationalOfficeId: "office:one" }
        : {
            employeeId: holder,
            employmentId,
            scopeType: "organization-unit",
            scopeId: "0190005f-0000-7000-8000-c9ae95875c9c",
            authority: "APPROVE",
          },
  })
  if (resource instanceof Error) {
    throw resource
  }
  return resource
}

function change(
  history: ReadonlyArray<ResourceRevisionValue>,
  basis = history,
  periods = schedule(),
  corrections: ReadonlyArray<CompanyResourceCorrection> = [],
) {
  const changed = CompanyEmploymentDependentChangeValue.create({
    employeeId,
    history,
    basis,
    corrections,
    schedule: periods,
  })
  if (changed instanceof Error) {
    throw changed
  }
  return changed.resources
}

test("退職は対象者の予約だけを閉じ、将来の別任用を維持する", () => {
  const history = [
    version(1),
    version(2, "2030-09-01", WorkforceIdValue.restoreOpaque("employee", "employee:two")),
    version(3, "2030-11-01"),
  ]
  expect(
    change(history).map((resource) => [
      String(resource.effectiveFrom),
      resource.effectiveTo?.toString() ?? null,
      resource.state,
    ]),
  ).toEqual([
    ["2030-07-01", "2030-09-01", "void"],
    ["2030-11-01", null, "void"],
  ])
})

test("退職日の訂正は元の任用を新しい終了日まで復元する", () => {
  const original = [version(1)]
  const history = [...original, ...change(original)]
  expect(
    change(history, original, schedule("2030-08-01")).map((resource) => [
      String(resource.effectiveFrom),
      resource.effectiveTo?.toString() ?? null,
      resource.state,
    ]),
  ).toEqual([["2030-07-01", "2030-08-01", "active"]])
})

test("退職日の訂正は、開始日を直す前の任期を復活させない", () => {
  const original = [version(1, "2030-02-01"), version(2, "2030-05-01")]
  const corrections = [
    { type: "office-assignment" as const, id: "appointment:one", revision: 2, correctsRevision: 1 },
  ]
  const read = (resources: ReadonlyArray<ResourceRevisionValue>) =>
    resources.map((resource) => [
      String(resource.effectiveFrom),
      resource.effectiveTo?.toString() ?? null,
      resource.state,
    ])
  const retired = change(original, original, schedule("2030-04-01"), corrections)
  expect(read(retired)).toEqual([["2030-05-01", null, "void"]])
  expect(
    read(change([...original, ...retired], original, schedule("2030-08-01"), corrections)),
  ).toEqual([["2030-05-01", "2030-08-01", "active"]])
})

test("再入社で終了済みの任用を復活させない", () => {
  const original = [version(1)]
  const history = [...original, ...change(original)]
  const periods = schedule()
  const previous = periods.employments[0]
  if (previous === undefined) {
    throw new Error("employment missing")
  }
  expect(
    change(history, history, {
      ...periods,
      employments: [
        ...periods.employments,
        {
          ...previous,
          employmentId: WorkforceIdValue.restoreOpaque("employment", "employment:two"),
          startsOn: "2030-09-01",
          endsOn: null,
        },
      ],
    }),
  ).toEqual([])
})

test("所属終了は同じ雇用の組織別決裁資格を閉じ、任用を推測で終了しない", () => {
  const authority = [version(1, "2030-03-01", employeeId, "organizational-authority")]
  expect(
    change(authority, authority, schedule(null, "2030-06-01")).map((resource) => [
      String(resource.effectiveFrom),
      resource.state,
    ]),
  ).toEqual([["2030-06-01", "void"]])
  const office = [version(1)]
  expect(change(office, office, schedule(null, "2030-06-01"))).toEqual([])
})

test("無効な期間と履歴の欠落を拒否する", () => {
  const history = [version(2)]
  expect(
    CompanyEmploymentDependentChangeValue.create({
      employeeId,
      history,
      basis: history,
      corrections: [],
      schedule: schedule(),
    }),
  ).toBeInstanceOf(Error)
  const valid = [version(1)]
  expect(
    CompanyEmploymentDependentChangeValue.create({
      employeeId,
      history: valid,
      basis: valid,
      corrections: [],
      schedule: schedule("invalid"),
    }),
  ).toBeInstanceOf(Error)
})

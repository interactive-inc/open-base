import {
  CompanyConflictError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { testDerivedId } from "@tests/system/system-test-id.test-support"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { OrganizationLifecycleValue } from "@open-base/core/company/organization/domain/values/organization-lifecycle.value"
import { describe, expect, test } from "vitest"
import { ProjectPersonnelActionService } from "@open-base/core/company/personnel/domain/services/project-personnel-action.service"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

function restoredAction(input: unknown) {
  const restored = PersonnelActionInputValue.create(input)

  if (restored instanceof Error) {
    throw restored
  }

  return restored.action
}

function project(initialStatus: "active" | "retired", employmentType: "PART_TIME" | null) {
  const employeeId = WorkforceIdValue.restoreOpaque("employee", "employee:initial")
  return new ProjectPersonnelActionService().project({
    schedule: { employments: [], statuses: [], assignments: [], responsibilities: [] },
    organizationSchedules: [],
    departments: [],
    employees: [{ id: employeeId, code: "INITIAL" }],
    command: {
      actionId: crypto.randomUUID(),
      employeeId,
      recordedAt: 100,
      input: restoredAction({
        kind: "initial_state",
        employeeCode: "INITIAL",
        eventOn: "2026-01-01",
        initialStatus,
        employmentType,
        departmentCode: null,
        positionTitle: null,
        managerEmployeeCode: null,
      }),
    },
  })
}
describe("初期状態の雇用区分", () => {
  test("有効な初期雇用には区分を要求し、その区分で契約を作る", () => {
    expect(project("active", null)).toMatchObject({ code: "personnel_action_invalid_transition" })
    const projected = project("active", "PART_TIME")
    if (projected instanceof Error) {
      throw projected
    }
    expect(projected.newEmploymentType).toBe("PART_TIME")
    expect(projected.schedule.employments).toHaveLength(1)
  })
  test("既に退職した初期状態では区分を捏造せず、契約を作らない", () => {
    const projected = project("retired", null)
    if (projected instanceof Error) {
      throw projected
    }
    expect(projected.newEmploymentType).toBeNull()
    expect(projected.schedule.employments).toHaveLength(0)
    expect(projected.mutations).toHaveLength(0)
  })
})

function fixture() {
  const managerId = WorkforceIdValue.restoreOpaque("employee", "employee:manager")
  const workerId = WorkforceIdValue.restoreOpaque("employee", "employee:worker")
  const organizationUnitId = WorkforceIdValue.restoreOpaque(
    "organization_unit",
    "0190005f-0000-7000-8000-42298cf34a48",
  )
  const schedules = [managerId, workerId].map((employeeId): LifecycleSchedule => {
    const employmentId = WorkforceIdValue.restoreOpaque(
      "employment",
      testDerivedId("employment", employeeId),
    )
    const period = {
      revision: 1,
      startsOn: "2030-01-01",
      endsOn: null,
      isVoid: false,
      recordedByActionId: "initial",
      recordedAt: 100,
      employeeId,
    }
    return {
      employments: [{ ...period, periodId: employmentId, employmentId }],
      statuses: [
        {
          ...period,
          periodId: `status:${employeeId}`,
          employmentPeriodId: employmentId,
          status: "active",
        },
      ],
      assignments:
        employeeId === managerId
          ? []
          : [
              {
                ...period,
                periodId: "assignment:worker",
                employmentPeriodId: employmentId,
                organizationUnitId,
                departmentCode: "COMPANY",
                assignmentType: "primary",
                positionTitle: "Member",
                managerEmployeeId: managerId,
              },
            ],
      responsibilities: [],
    }
  })
  const manager = schedules[0]
  const worker = schedules[1]
  if (manager === undefined || worker === undefined) {
    throw new Error("schedule missing")
  }
  const departments: OrganizationUnitPeriodValue[] = [
    {
      periodId: WorkforceIdValue.restoreOpaque("period", "period:company"),
      revision: 1,
      startsOn: CalendarDateValue.restore("2030-01-01"),
      endsOn: null,
      isVoid: false,
      recordedByActionId: WorkforceIdValue.restoreOpaque("personnel_action", "initial"),
      recordedAt: 100,
      organizationUnitId,
      code: "COMPANY",
      officialName: "Company",
      kind: "COMPANY",
      parentOrganizationUnitId: null,
    },
  ]
  const command: Parameters<ProjectPersonnelActionService["project"]>[0]["command"] = {
    actionId: crypto.randomUUID(),
    employeeId: managerId,
    recordedAt: 200,
    input: {
      kind: "retired",
      employeeCode: "MANAGER",
      retirementOn: CalendarDateValue.restore("2030-06-30"),
    },
  }
  return {
    managerId,
    workerId,
    manager,
    worker,
    props: {
      schedule: manager,
      organizationSchedules: schedules,
      departments,
      employees: [
        { id: managerId, code: "MANAGER" },
        { id: workerId, code: "WORKER" },
      ],
      command,
    },
  }
}

describe("未接続の所属に記録した上長の退職", () => {
  test("部下の所属を保ち、退職翌日から上長だけを外す", () => {
    const context = fixture()
    expect(
      new OrganizationLifecycleValue({
        schedules: context.props.organizationSchedules,
        departments: context.props.departments,
      }).error,
    ).toBeNull()
    const projected = new ProjectPersonnelActionService().project(context.props)
    expect(projected).not.toBeInstanceOf(Error)
    if (projected instanceof Error) {
      throw projected
    }
    const mutations = projected.mutations.filter((mutation) => mutation.periodType === "assignment")
    expect(mutations.map((mutation) => mutation.after)).toMatchObject([
      {
        periodId: "assignment:worker",
        employeeId: context.workerId,
        startsOn: "2030-01-01",
        endsOn: "2030-07-01",
        managerEmployeeId: context.managerId,
        positionTitle: "Member",
      },
      {
        employeeId: context.workerId,
        startsOn: "2030-07-01",
        endsOn: null,
        managerEmployeeId: null,
        positionTitle: "Member",
      },
    ])
    expect(projected.schedule.assignments).toHaveLength(0)
    expect(projected.affectsOrganization).toBe(true)
    expect(context.worker.assignments[0]?.endsOn).toBeNull()
    expect(context.manager.employments[0]?.endsOn).toBeNull()
  })

  test("元の雇用終端以後に確認済みの再雇用と上長指定を保ち、短縮した空白だけを外す", () => {
    const context = fixture()
    const originalEmployment = context.manager.employments[0]!
    const originalStatus = context.manager.statuses[0]!
    const futureEmploymentId = WorkforceIdValue.restoreOpaque(
      "employment",
      "employment:confirmed-rehire",
    )
    const manager: LifecycleSchedule = {
      ...context.manager,
      employments: [
        { ...originalEmployment, endsOn: "2031-01-01" },
        {
          ...originalEmployment,
          periodId: futureEmploymentId,
          employmentId: futureEmploymentId,
          startsOn: "2031-01-01",
        },
      ],
      statuses: [
        { ...originalStatus, endsOn: "2031-01-01" },
        {
          ...originalStatus,
          periodId: "status:confirmed-rehire",
          employmentPeriodId: futureEmploymentId,
          startsOn: "2031-01-01",
        },
      ],
    }
    const schedules = [manager, context.worker]
    expect(
      new OrganizationLifecycleValue({
        schedules,
        departments: context.props.departments,
      }).error,
    ).toBeNull()
    const projected = new ProjectPersonnelActionService().project({
      ...context.props,
      schedule: manager,
      organizationSchedules: schedules,
    })
    if (projected instanceof Error) {
      throw projected
    }
    expect(
      projected.mutations
        .filter((mutation) => mutation.periodType === "assignment")
        .map((mutation) => [
          mutation.after.startsOn,
          mutation.after.endsOn,
          mutation.after.managerEmployeeId,
        ]),
    ).toEqual([
      ["2030-01-01", "2030-07-01", context.managerId],
      ["2030-07-01", "2031-01-01", null],
      ["2031-01-01", null, context.managerId],
    ])
    expect(projected.schedule.employments[1]).toEqual(manager.employments[1])
  })

  test("退職日までに終了する所属には新しい版を作らない", () => {
    const context = fixture()
    const worker: LifecycleSchedule = {
      ...context.worker,
      assignments: context.worker.assignments.map((period) => ({
        ...period,
        endsOn: "2030-07-01",
      })),
    }
    const projected = new ProjectPersonnelActionService().project({
      ...context.props,
      organizationSchedules: [context.manager, worker],
    })
    if (projected instanceof Error) {
      throw projected
    }
    expect(projected.mutations.filter((mutation) => mutation.periodType === "assignment")).toEqual(
      [],
    )
    expect(projected.affectsOrganization).toBe(false)
  })

  test("退職後に開始する兼務の開始・終了・役職を維持し、上長だけを外す", () => {
    const context = fixture()
    const worker: LifecycleSchedule = {
      ...context.worker,
      assignments: context.worker.assignments.map((period) => ({
        ...period,
        assignmentType: "concurrent",
        startsOn: "2030-09-01",
        endsOn: "2031-01-01",
      })),
    }
    const projected = new ProjectPersonnelActionService().project({
      ...context.props,
      organizationSchedules: [context.manager, worker],
    })
    if (projected instanceof Error) {
      throw projected
    }
    expect(
      projected.mutations
        .filter((mutation) => mutation.periodType === "assignment")
        .map((mutation) => mutation.after),
    ).toEqual([
      {
        ...worker.assignments[0],
        revision: 2,
        managerEmployeeId: null,
        recordedByActionId: context.props.command.actionId,
        recordedAt: context.props.command.recordedAt,
      },
    ])
  })

  test("別上長への将来の交代を保全する", () => {
    const context = fixture()
    const managerId = WorkforceIdValue.restoreOpaque("employee", "employee:future-manager")
    const employmentId = WorkforceIdValue.restoreOpaque("employment", "employment:future-manager")
    const manager: LifecycleSchedule = {
      ...context.manager,
      employments: context.manager.employments.map((period) => ({
        ...period,
        periodId: employmentId,
        employmentId,
        employeeId: managerId,
      })),
      statuses: context.manager.statuses.map((period) => ({
        ...period,
        periodId: "status:future-manager",
        employmentPeriodId: employmentId,
        employeeId: managerId,
      })),
    }
    const assignment = context.worker.assignments[0]!
    const worker: LifecycleSchedule = {
      ...context.worker,
      assignments: [
        { ...assignment, endsOn: "2030-10-01" },
        {
          ...assignment,
          periodId: "assignment:future-manager",
          startsOn: "2030-10-01",
          managerEmployeeId: managerId,
        },
      ],
    }
    const projected = new ProjectPersonnelActionService().project({
      ...context.props,
      organizationSchedules: [context.manager, worker, manager],
      employees: [...context.props.employees, { id: managerId, code: "FUTURE" }],
    })
    if (projected instanceof Error) {
      throw projected
    }
    const assignments = projected.mutations.filter(
      (mutation) => mutation.periodType === "assignment",
    )
    expect(
      assignments.map((mutation) => [
        mutation.after.startsOn,
        mutation.after.endsOn,
        mutation.after.managerEmployeeId,
      ]),
    ).toEqual([
      ["2030-01-01", "2030-07-01", context.managerId],
      ["2030-07-01", "2030-10-01", null],
    ])
    expect(
      assignments.some((mutation) => mutation.after.periodId === "assignment:future-manager"),
    ).toBe(false)
  })
})

test("同じ従業員の期間の表が二つある食い違いは利用不可、雇用期間の重複は競合として返す", () => {
  const context = fixture()
  const manager = context.manager
  const employment = manager.employments[0]!
  const overlapping = {
    ...employment,
    periodId: "employment:overlapping",
    employmentId: WorkforceIdValue.restoreOpaque("employment", "employment:overlapping"),
  }
  const validate = (schedules: ReadonlyArray<LifecycleSchedule>) =>
    new OrganizationLifecycleValue({
      schedules,
      departments: context.props.departments,
    }).error
  expect(validate([manager, manager])).toMatchObject({
    constructor: CompanyUnavailableError,
    code: "lifecycle_projection_mismatch",
  })
  expect(validate([{ ...manager, employments: [employment, overlapping] }])).toMatchObject({
    constructor: CompanyConflictError,
    code: "employment_period_conflict",
  })
})

import {
  type ValidateWorkforceLifecycleScheduleProps,
  type WorkforceInvariantViolation,
  type ValidateWorkforceLifecycleSchedulesProps,
} from "@open-base/core/company/organization/lib/workforce-invariant"
import { WorkforceInvariantViolationValue } from "@open-base/core/company/organization/domain/values/workforce-invariant-violation.value"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { workforcePeriod } from "@open-base/core/company/workforce/lib/workforce-period"
import { managementChain } from "@open-base/core/company/organization/lib/management-chain"
import {
  type WorkforceLifecycleSchedule,
  type WorkforceSchedule,
} from "@open-base/core/company/workforce/lib/workforce-schedule"
import { employeeIdentity } from "@open-base/core/company/workforce/lib/employee-identity"
import {
  periodContainsPeriod,
  periodsHaveOverlap,
  periodsOverlap,
} from "@open-base/core/lib/period/half-open-period"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { periodsContainPeriod } from "@open-base/core/lib/period/periods-contain-period"
import { isValidOrgResponsibilityType } from "@open-base/core/company/kernel/lib/org-responsibility-type"
import { type OrganizationUnitPeriod } from "@open-base/core/company/organization/lib/organization-unit"

function validateWorkforceLifecycleSchedule(
  props: ValidateWorkforceLifecycleScheduleProps,
): WorkforceInvariantViolation | null {
  return (
    validateWorkforceLifecycleOwner(props.schedule) ??
    validateWorkforcePeriodVersions(props.schedule) ??
    validateWorkforceEmploymentStatuses(props.schedule) ??
    validateWorkforceAssignments(props.schedule, props.organizationUnitPeriods) ??
    validateWorkforceResponsibilities([props.schedule], props.organizationUnitPeriods)
  )
}

function validateWorkforceLifecycleSchedules(
  props: ValidateWorkforceLifecycleSchedulesProps,
): WorkforceInvariantViolation | null {
  const employeeIds = new Set<EmployeeId>()
  for (const schedule of props.schedules) {
    if (employeeIds.has(schedule.employeeId)) {
      return new WorkforceInvariantViolationValue({
        code: "invalid_employee",
        message: "employee appears more than once",
      })
    }
    employeeIds.add(schedule.employeeId)
    const result = validateWorkforceLifecycleSchedule({
      schedule,
      organizationUnitPeriods: props.organizationUnitPeriods,
    })
    if (result !== null) return result
  }
  return validateWorkforceManagers(props.schedules)
}

function validateWorkforceManagers(
  schedules: ReadonlyArray<WorkforceLifecycleSchedule>,
): WorkforceInvariantViolation | null {
  for (const date of workforcePeriod.listWorkforceScheduleBoundaryDates(schedules)) {
    const relations = managementChain.listActiveWorkforceManagerRelations(schedules, date)
    for (const relation of relations) {
      const manager = schedules.find(
        (schedule) => schedule.employeeId === relation.managerEmployeeId,
      )
      if (manager === undefined || !workforcePeriod.isWorkforceScheduleActiveAt(manager, date)) {
        return new WorkforceInvariantViolationValue({
          code: "manager_not_active",
          message: "manager is not active on assignment date",
        })
      }
    }
    if (managementChain.workforceManagerRelationsHaveCycle(relations)) {
      return new WorkforceInvariantViolationValue({
        code: "manager_cycle",
        message: "management chain contains a cycle",
      })
    }
  }
  return null
}

function validateWorkforceEmployee(
  schedule: WorkforceSchedule,
): WorkforceInvariantViolation | null {
  const employee = schedule.employee
  if (!employeeIdentity.isCanonicalEmployeeIdentity(employee)) {
    return new WorkforceInvariantViolationValue({
      code: "invalid_employee",
      message: "employee profile is not canonical",
    })
  }

  if (schedule.accountLink !== null && schedule.accountLink.employeeId !== employee.id) {
    return new WorkforceInvariantViolationValue({
      code: "account_link_mismatch",
      message: "account link belongs to another employee",
    })
  }
  return null
}

function validateWorkforceLifecycleOwner(
  schedule: WorkforceLifecycleSchedule,
): WorkforceInvariantViolation | null {
  const ownedPeriods = [
    ...schedule.employments,
    ...schedule.statuses,
    ...schedule.assignments,
    ...schedule.responsibilities,
  ]
  if (ownedPeriods.some((period) => period.employeeId !== schedule.employeeId)) {
    return new WorkforceInvariantViolationValue({
      code: "employee_mismatch",
      message: "period belongs to another employee",
    })
  }
  return null
}

function validateWorkforceEmploymentStatuses(
  schedule: WorkforceLifecycleSchedule,
): WorkforceInvariantViolation | null {
  const employments = workforcePeriod.activeWorkforcePeriods(schedule.employments)
  if (periodsHaveOverlap(employments)) {
    return new WorkforceInvariantViolationValue({
      code: "employment_overlap",
      message: "employment periods overlap",
    })
  }

  const statuses = workforcePeriod.activeWorkforcePeriods(schedule.statuses)
  for (const status of statuses) {
    const employment = workforcePeriod.findWorkforceEmployment(schedule, status.employmentId)
    if (employment === undefined || !periodContainsPeriod(employment, status)) {
      return new WorkforceInvariantViolationValue({
        code: "status_outside_employment",
        message: "status is outside its employment",
      })
    }
  }

  for (const employment of employments) {
    const employmentStatuses = statuses
      .filter((status) => status.employmentId === employment.employmentId)
      .sort((left, right) => left.startsOn.localeCompare(right.startsOn))
    if (
      employmentStatuses.length === 0 ||
      employmentStatuses[0]?.startsOn !== employment.startsOn ||
      employmentStatuses.at(-1)?.endsOn !== employment.endsOn
    ) {
      return new WorkforceInvariantViolationValue({
        code: "status_gap_or_overlap",
        message: "statuses do not cover the employment",
      })
    }
    for (let index = 0; index < employmentStatuses.length - 1; index += 1) {
      if (employmentStatuses[index]?.endsOn !== employmentStatuses[index + 1]?.startsOn) {
        return new WorkforceInvariantViolationValue({
          code: "status_gap_or_overlap",
          message: "statuses contain a gap or overlap",
        })
      }
    }
  }
  return null
}

function validateWorkforcePeriodVersions(
  schedule: WorkforceLifecycleSchedule,
): WorkforceInvariantViolation | null {
  if (
    schedule.baselineState !== undefined &&
    (!CalendarDateValue.isValid(schedule.baselineState.asOf) ||
      (schedule.baselineState.status !== "PRE_HIRE" &&
        schedule.baselineState.status !== "TERMINATED"))
  ) {
    return new WorkforceInvariantViolationValue({
      code: "invalid_period",
      message: "workforce baseline state is not canonical",
    })
  }
  const periods = [
    ...schedule.employments,
    ...schedule.statuses,
    ...schedule.assignments,
    ...schedule.responsibilities,
  ]
  const periodIds = new Set<string>()

  for (const period of periods) {
    if (
      !Number.isSafeInteger(period.revision) ||
      period.revision < 1 ||
      !Number.isSafeInteger(period.recordedAt) ||
      period.recordedAt < 0 ||
      !CalendarDateValue.isValid(period.startsOn) ||
      (period.endsOn !== null &&
        (!CalendarDateValue.isValid(period.endsOn) || period.startsOn >= period.endsOn))
    ) {
      return new WorkforceInvariantViolationValue({
        code: "invalid_period",
        message: "period version is not canonical",
      })
    }
    if (periodIds.has(period.periodId)) {
      return new WorkforceInvariantViolationValue({
        code: "duplicate_period",
        message: "schedule contains more than one latest period version",
      })
    }
    periodIds.add(period.periodId)
  }
  return null
}

function validateWorkforceResponsibilities(
  schedules: ReadonlyArray<WorkforceLifecycleSchedule>,
  organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriod>,
): WorkforceInvariantViolation | null {
  const responsibilities = schedules.flatMap((schedule) =>
    workforcePeriod.activeWorkforcePeriods(schedule.responsibilities),
  )
  for (const responsibility of responsibilities) {
    if (!isValidOrgResponsibilityType(responsibility.responsibilityType)) {
      return new WorkforceInvariantViolationValue({
        code: "invalid_responsibility",
        message: "responsibility type is not canonical",
      })
    }
    if (
      !periodsContainPeriod(
        organizationUnitPeriods.filter(
          (unit) => !unit.isVoid && unit.organizationUnitId === responsibility.organizationUnitId,
        ),
        responsibility,
      )
    ) {
      return new WorkforceInvariantViolationValue({
        code: "inactive_organization_unit",
        message: "responsibility uses an inactive organization unit",
      })
    }
    const holder = schedules.find((schedule) => schedule.employeeId === responsibility.employeeId)
    const employment = holder?.employments.find(
      (period) =>
        !period.isVoid &&
        period.employmentId === responsibility.employmentId &&
        periodContainsPeriod(period, responsibility),
    )
    if (employment === undefined) {
      return new WorkforceInvariantViolationValue({
        code: "responsibility_outside_employment",
        message: "responsibility holder is not employed for the full period",
      })
    }
    const assignments =
      holder?.assignments.filter(
        (period) =>
          !period.isVoid &&
          period.employeeId === responsibility.employeeId &&
          period.employmentId === responsibility.employmentId &&
          period.organizationUnitId === responsibility.organizationUnitId,
      ) ?? []
    if (!periodsContainPeriod(assignments, responsibility)) {
      return new WorkforceInvariantViolationValue({
        code: "responsibility_without_assignment",
        message: "responsibility holder is not assigned to the organization unit",
      })
    }
  }

  for (const responsibility of responsibilities) {
    if (
      responsibilities.some(
        (candidate) =>
          candidate.periodId !== responsibility.periodId &&
          candidate.employeeId === responsibility.employeeId &&
          candidate.organizationUnitId === responsibility.organizationUnitId &&
          candidate.responsibilityType === responsibility.responsibilityType &&
          periodsOverlap(candidate, responsibility),
      )
    ) {
      return new WorkforceInvariantViolationValue({
        code: "responsibility_overlap",
        message: "equivalent responsibilities overlap",
      })
    }
  }
  return null
}

function validateWorkforceAssignments(
  schedule: WorkforceLifecycleSchedule,
  organizationUnitPeriods: ReadonlyArray<OrganizationUnitPeriod>,
): WorkforceInvariantViolation | null {
  const assignments = workforcePeriod.activeWorkforcePeriods(schedule.assignments)
  for (const assignment of assignments) {
    const employment = workforcePeriod.findWorkforceEmployment(schedule, assignment.employmentId)
    if (employment === undefined || !periodContainsPeriod(employment, assignment)) {
      return new WorkforceInvariantViolationValue({
        code: "assignment_outside_employment",
        message: "assignment is outside its employment",
      })
    }
    if (
      !periodsContainPeriod(
        organizationUnitPeriods.filter(
          (unit) => !unit.isVoid && unit.organizationUnitId === assignment.organizationUnitId,
        ),
        assignment,
      )
    ) {
      return new WorkforceInvariantViolationValue({
        code: "inactive_organization_unit",
        message: "assignment uses an inactive organization unit",
      })
    }
    if (assignment.managerEmployeeId === assignment.employeeId) {
      return new WorkforceInvariantViolationValue({
        code: "self_manager",
        message: "employee cannot manage itself",
      })
    }
  }

  if (
    periodsHaveOverlap(assignments.filter((assignment) => assignment.assignmentType === "PRIMARY"))
  ) {
    return new WorkforceInvariantViolationValue({
      code: "primary_assignment_overlap",
      message: "primary assignments overlap",
    })
  }

  for (const assignment of assignments) {
    if (
      assignments.some(
        (candidate) =>
          candidate.periodId !== assignment.periodId &&
          candidate.organizationUnitId === assignment.organizationUnitId &&
          candidate.assignmentType === assignment.assignmentType &&
          periodsOverlap(candidate, assignment),
      )
    ) {
      return new WorkforceInvariantViolationValue({
        code: "assignment_overlap",
        message: "equivalent assignments overlap",
      })
    }
  }
  return null
}

export const workforceLifecycle = Object.freeze({
  validateWorkforceLifecycleSchedule,
  validateWorkforceLifecycleSchedules,
  validateWorkforceManagers,
  validateWorkforceEmployee,
})

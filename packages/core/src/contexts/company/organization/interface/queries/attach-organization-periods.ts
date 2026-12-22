import { InvalidOrganizationPeriodProjectionError } from "@open-base/core/company/organization/domain/errors"
import type {
  OrgAssignmentPeriod,
  OrgResponsibilityPeriod,
  WorkforceScheduleProps,
} from "@open-base/core/company/organization/domain/entities/workforce-schedule.entity"
import type { WorkforceLifecycleSchedule } from "@open-base/core/company/workforce/lib/workforce-schedule"
import {
  OrganizationPeriodProjection,
  type OrgAssignmentProjectionRow,
  type OrgResponsibilityProjectionRow,
} from "@open-base/core/company/organization/interface/queries/utils"

type Props<TSchedule> = Readonly<{
  schedules: ReadonlyArray<TSchedule>
  assignmentRows: ReadonlyArray<OrgAssignmentProjectionRow>
  responsibilityRows: ReadonlyArray<OrgResponsibilityProjectionRow>
}>

/** 組織の期間ごとの最新の版を、従業員ごとの履歴に合成する。 */
export class AttachOrganizationPeriods {
  execute<TSchedule extends WorkforceScheduleProps | WorkforceLifecycleSchedule>(
    props: Props<TSchedule>,
  ): ReadonlyArray<TSchedule> {
    const assignmentsByEmployee = new Map<
      OrgAssignmentPeriod["employeeId"],
      OrgAssignmentPeriod[]
    >()

    for (const period of OrganizationPeriodProjection.assignments(props.assignmentRows)) {
      const values = assignmentsByEmployee.get(period.employeeId) ?? []

      values.push(period)
      assignmentsByEmployee.set(period.employeeId, values)
    }

    const responsibilitiesByEmployee = new Map<
      OrgResponsibilityPeriod["employeeId"],
      OrgResponsibilityPeriod[]
    >()

    for (const period of OrganizationPeriodProjection.responsibilities(props.responsibilityRows)) {
      const values = responsibilitiesByEmployee.get(period.employeeId) ?? []

      values.push(period)
      responsibilitiesByEmployee.set(period.employeeId, values)
    }

    const scheduleEmployeeId = (schedule: TSchedule) =>
      "employee" in schedule ? schedule.employee.id : schedule.employeeId

    const knownEmployees = new Set(props.schedules.map(scheduleEmployeeId))

    if (
      [...assignmentsByEmployee.keys(), ...responsibilitiesByEmployee.keys()].some(
        (employeeId) => !knownEmployees.has(employeeId),
      )
    ) {
      throw new InvalidOrganizationPeriodProjectionError()
    }

    return props.schedules.map((schedule) => {
      const employeeId = scheduleEmployeeId(schedule)

      return {
        ...schedule,
        assignments: assignmentsByEmployee.get(employeeId) ?? [],
        responsibilities: responsibilitiesByEmployee.get(employeeId) ?? [],
      }
    })
  }
}

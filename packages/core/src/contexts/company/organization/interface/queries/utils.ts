import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { InvalidOrganizationPeriodProjectionError } from "@open-base/core/company/organization/domain/errors"
import type {
  OrgAssignmentPeriod,
  OrgResponsibilityPeriod,
} from "@open-base/core/company/organization/domain/entities/workforce-schedule.entity"
import {
  type OrgAssignmentType,
  orgAssignmentTypes,
} from "@open-base/core/company/workforce/lib/org-assignment-type"
import { isValidOrgResponsibilityType } from "@open-base/core/company/kernel/lib/org-responsibility-type"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"

export type PeriodProjectionRow = Readonly<{
  periodId: string
  revision: number
  employmentId: string
  employeeId: string
  organizationUnitId: string
  startsOn: string
  endsOn: string | null
  isVoid: boolean
  recordedByActionId: string
  recordedAt: number | Date
}>

export type OrgAssignmentProjectionRow = PeriodProjectionRow &
  Readonly<{
    assignmentType: string
    positionTitle: string | null
    managerEmployeeId: string | null
  }>

export type OrgResponsibilityProjectionRow = PeriodProjectionRow &
  Readonly<{ responsibilityType: string }>

export class OrganizationPeriodProjection {
  static timestamp(value: number | Date): number {
    return value instanceof Date ? value.getTime() : value
  }

  static latestRows<TRow extends PeriodProjectionRow>(
    rows: ReadonlyArray<TRow>,
  ): ReadonlyArray<TRow> {
    const latest = new Map<string, TRow>()

    for (const row of rows) {
      const current = latest.get(row.periodId)

      if (current === undefined || current.revision < row.revision) {
        latest.set(row.periodId, row)
      }
    }

    return [...latest.values()].sort(
      (left, right) =>
        left.startsOn.localeCompare(right.startsOn) || left.periodId.localeCompare(right.periodId),
    )
  }

  static common(row: PeriodProjectionRow) {
    return {
      periodId: restoreOpaqueWorkforceId("period", row.periodId),
      revision: row.revision,
      employmentId: restoreOpaqueWorkforceId("employment", row.employmentId),
      employeeId: restoreOpaqueWorkforceId("employee", row.employeeId),
      organizationUnitId: restoreOpaqueWorkforceId("organization_unit", row.organizationUnitId),
      startsOn: CalendarDateValue.restore(row.startsOn),
      endsOn: row.endsOn === null ? null : CalendarDateValue.restore(row.endsOn),
      isVoid: row.isVoid,
      recordedByActionId: restoreOpaqueWorkforceId("personnel_action", row.recordedByActionId),
      recordedAt: OrganizationPeriodProjection.timestamp(row.recordedAt),
    }
  }

  static assignments(
    rows: ReadonlyArray<OrgAssignmentProjectionRow>,
  ): ReadonlyArray<OrgAssignmentPeriod> {
    return OrganizationPeriodProjection.latestRows(rows).map((row) => {
      if (!orgAssignmentTypes.includes(row.assignmentType as OrgAssignmentType)) {
        throw new InvalidOrganizationPeriodProjectionError()
      }

      return {
        ...OrganizationPeriodProjection.common(row),
        assignmentType: row.assignmentType as OrgAssignmentType,
        positionTitle: row.positionTitle,
        managerEmployeeId:
          row.managerEmployeeId === null
            ? null
            : restoreOpaqueWorkforceId("employee", row.managerEmployeeId),
      }
    })
  }

  static responsibilities(
    rows: ReadonlyArray<OrgResponsibilityProjectionRow>,
  ): ReadonlyArray<OrgResponsibilityPeriod> {
    return OrganizationPeriodProjection.latestRows(rows).map((row) => {
      if (!isValidOrgResponsibilityType(row.responsibilityType)) {
        throw new InvalidOrganizationPeriodProjectionError()
      }

      return {
        ...OrganizationPeriodProjection.common(row),
        responsibilityType: row.responsibilityType,
      }
    })
  }
}

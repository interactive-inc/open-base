import type { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { EmploymentId } from "@open-base/core/company/kernel/domain/values/employment-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"

/** 有効日と訂正revisionを持つCompany従業員ライフサイクルの共通期間。 */
type PeriodVersion = {
  periodId: string
  revision: number
  startsOn: string
  endsOn: string | null
  isVoid: boolean
  recordedByActionId: string
  recordedAt: number
}

/** 一人の従業員の雇用、状態、所属、責任の期間の版を並べた、人事の発令が読み書きする履歴。 */
export type LifecycleSchedule = {
  employments: ReadonlyArray<
    PeriodVersion & {
      employeeId: EmployeeId
      employmentId: EmploymentId
    }
  >
  statuses: ReadonlyArray<
    PeriodVersion & {
      employmentPeriodId: EmploymentId
      employeeId: EmployeeId
      status: "active" | "leave"
    }
  >
  assignments: ReadonlyArray<
    PeriodVersion & {
      employmentPeriodId: EmploymentId
      employeeId: EmployeeId
      organizationUnitId: OrganizationUnitId
      departmentCode: string
      assignmentType: "primary" | "concurrent"
      positionTitle: string | null
      managerEmployeeId: EmployeeId | null
    }
  >
  responsibilities: ReadonlyArray<
    PeriodVersion & {
      employmentId: EmploymentId
      organizationUnitId: OrganizationUnitId
      departmentCode: string
      responsibilityType: "department_manager" | OrgResponsibilityTypeValue["type"]
      employeeId: EmployeeId
    }
  >
}

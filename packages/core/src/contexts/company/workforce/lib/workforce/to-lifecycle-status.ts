import type { EmploymentStatus } from "@open-base/core/company/employment/lib/employment-status"
import type { LifecycleEmployeeStatus } from "@open-base/core/company/workforce/lib/lifecycle-employee-status"

/** 共通Workforceの在籍状態を既存APIの語彙へ変換する。 */
export function toLifecycleStatus(status: EmploymentStatus): LifecycleEmployeeStatus {
  if (status === "PRE_HIRE") {
    return "prehire"
  }
  if (status === "ACTIVE") {
    return "active"
  }
  if (status === "ON_LEAVE") {
    return "leave"
  }

  return "retired"
}

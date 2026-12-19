import type { EmploymentStatus } from "@open-base/core/company/employment/domain/definitions/employment-status.definition"
import type { LifecycleEmployeeStatus } from "@open-base/core/company/workforce/domain/definitions/lifecycle-employee-status.definition"

/** 共通Workforceの在籍状態を既存APIの語彙へ変換する。 */
export function toLifecycleStatus(status: EmploymentStatus): LifecycleEmployeeStatus {
  if (status === "PRE_HIRE") return "prehire"
  if (status === "ACTIVE") return "active"
  if (status === "ON_LEAVE") return "leave"

  return "retired"
}

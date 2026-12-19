import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/restore-workforce-id.definition"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"

export function toWorkforceEmployeeId(value: number | string): EmployeeId {
  return restoreWorkforceId("employee", String(value))
}

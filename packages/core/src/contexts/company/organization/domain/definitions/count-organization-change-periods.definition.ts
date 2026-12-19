import type { OrganizationChangeSet } from "@open-base/core/company/organization/domain/definitions/organization-change.definition"

export function countOrganizationChangePeriods(change: OrganizationChangeSet): number {
  return change.unitPeriods.length + change.assignments.length + change.responsibilities.length
}

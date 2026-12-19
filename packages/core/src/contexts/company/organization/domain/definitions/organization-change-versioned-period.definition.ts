import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/domain/definitions/organization-unit.definition"
import type {
  OrgAssignmentPeriod,
  OrgResponsibilityPeriod,
} from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export type OrganizationChangeVersionedPeriod =
  | OrganizationUnitPeriod
  | OrgAssignmentPeriod
  | OrgResponsibilityPeriod

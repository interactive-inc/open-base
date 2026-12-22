import type { OrganizationUnitPeriod } from "@open-base/core/company/organization/lib/organization-unit"
import type {
  OrgAssignmentPeriod,
  OrgResponsibilityPeriod,
} from "@open-base/core/company/workforce/lib/workforce-schedule"

export type OrganizationChangeVersionedPeriod =
  | OrganizationUnitPeriod
  | OrgAssignmentPeriod
  | OrgResponsibilityPeriod

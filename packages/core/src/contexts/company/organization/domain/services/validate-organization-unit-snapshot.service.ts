import { OrganizationInvariantViolationValue } from "@open-base/core/company/organization/domain/values/organization-invariant-violation.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { organizationUnitPeriods } from "@open-base/core/company/organization/lib/organization-unit-periods"
import type { OrganizationInvariantViolation } from "@open-base/core/company/organization/lib/organization-invariant"
import type { OrganizationUnitSnapshot } from "@open-base/core/company/organization/lib/organization-unit"

export class ValidateOrganizationUnitSnapshotService {
  /** OrgUnitの最新revision projectionを全期間についてfail closedで検証する。 */
  validate(snapshot: OrganizationUnitSnapshot): OrganizationInvariantViolation | null {
    if (
      !Number.isSafeInteger(snapshot.revision) ||
      snapshot.revision < 0 ||
      !CalendarDateValue.isValid(snapshot.asOf)
    ) {
      return new OrganizationInvariantViolationValue({
        code: "invalid_snapshot",
        message: "organization snapshot is not canonical",
      })
    }

    const periods = organizationUnitPeriods.listActiveOrganizationUnitPeriods(snapshot.units)

    return (
      organizationUnitPeriods.validateOrganizationUnitPeriods(snapshot.units) ??
      organizationUnitPeriods.validateOrganizationUnitOverlaps(periods) ??
      organizationUnitPeriods.validateOrganizationUnitParents(periods) ??
      (organizationUnitPeriods
        .listOrganizationUnitBoundaryDates(periods)
        .some((date) => organizationUnitPeriods.organizationUnitHierarchyHasCycleAt(periods, date))
        ? new OrganizationInvariantViolationValue({
            code: "hierarchy_cycle",
            message: "organization hierarchy contains a cycle",
          })
        : null)
    )
  }
}

import { OrganizationInvariantViolationValue } from "@/contexts/company/organization/domain/values/organization-invariant-violation.value"
import { isCalendarDate } from "@/contexts/company/ledger/domain/definitions/is-calendar-date.definition"
import { listActiveOrganizationUnitPeriods } from "@/contexts/company/organization/domain/definitions/list-active-organization-unit-periods.definition"
import { listOrganizationUnitBoundaryDates } from "@/contexts/company/organization/domain/definitions/list-organization-unit-boundary-dates.definition"
import { organizationUnitHierarchyHasCycleAt } from "@/contexts/company/organization/domain/policies/organization-unit-hierarchy-has-cycle-at.policy"
import type { OrganizationInvariantViolation } from "@/contexts/company/organization/domain/definitions/organization-invariant.definition"
import type { OrganizationUnitSnapshot } from "@/contexts/company/organization/domain/definitions/organization-unit.definition"
import { validateOrganizationUnitOverlaps } from "@/contexts/company/organization/domain/policies/validate-organization-unit-overlaps.policy"
import { validateOrganizationUnitParents } from "@/contexts/company/organization/domain/policies/validate-organization-unit-parents.policy"
import { validateOrganizationUnitPeriods } from "@/contexts/company/organization/domain/policies/validate-organization-unit-periods.policy"

/** OrgUnitの最新revision projectionを全期間についてfail closedで検証する。 */
export function validateOrganizationUnitSnapshot(
  snapshot: OrganizationUnitSnapshot,
): OrganizationInvariantViolation | null {
  if (
    !Number.isSafeInteger(snapshot.revision) ||
    snapshot.revision < 0 ||
    !isCalendarDate(snapshot.asOf)
  ) {
    return new OrganizationInvariantViolationValue(
      "invalid_snapshot",
      "organization snapshot is not canonical",
    )
  }

  const periods = listActiveOrganizationUnitPeriods(snapshot.units)
  return (
    validateOrganizationUnitPeriods(snapshot.units) ??
    validateOrganizationUnitOverlaps(periods) ??
    validateOrganizationUnitParents(periods) ??
    (listOrganizationUnitBoundaryDates(periods).some((date) =>
      organizationUnitHierarchyHasCycleAt(periods, date),
    )
      ? new OrganizationInvariantViolationValue(
          "hierarchy_cycle",
          "organization hierarchy contains a cycle",
        )
      : null)
  )
}

import { OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import type { OrganizationChangeVersionedPeriod } from "@open-base/core/company/organization/domain/values/organization-change-versioned-period.value"

export class ReplaceOrganizationChangePeriodsService {
  replace<TPeriod extends OrganizationChangeVersionedPeriod>(
    current: ReadonlyArray<TPeriod>,
    additions: ReadonlyArray<TPeriod>,
  ): ReadonlyArray<TPeriod> | OrganizationChangeValidationError {
    const latest = new Map(current.map((period) => [period.periodId, period]))

    for (const addition of additions) {
      const previous = latest.get(addition.periodId)

      if (
        addition.revision !== (previous?.revision ?? 0) + 1 ||
        (previous !== undefined && !this.hasSameOwner(previous, addition))
      ) {
        return new OrganizationChangeValidationError("invalid_revision")
      }

      latest.set(addition.periodId, addition)
    }

    return [...latest.values()]
  }

  private hasSameOwner(
    left: OrganizationChangeVersionedPeriod,
    right: OrganizationChangeVersionedPeriod,
  ): boolean {
    if ("officialName" in left || "officialName" in right) {
      return (
        "officialName" in left &&
        "officialName" in right &&
        left.organizationUnitId === right.organizationUnitId
      )
    }

    if ("assignmentType" in left || "assignmentType" in right) {
      return (
        "assignmentType" in left &&
        "assignmentType" in right &&
        left.employmentId === right.employmentId &&
        left.employeeId === right.employeeId &&
        left.organizationUnitId === right.organizationUnitId &&
        left.assignmentType === right.assignmentType
      )
    }

    return (
      left.employmentId === right.employmentId &&
      left.employeeId === right.employeeId &&
      left.organizationUnitId === right.organizationUnitId &&
      left.responsibilityType === right.responsibilityType
    )
  }
}

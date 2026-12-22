import {
  type OrganizationUnitPeriod,
  organizationUnitKinds,
} from "@open-base/core/company/organization/lib/organization-unit"
import {
  type CalendarDate,
  CalendarDateValue,
} from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { type OrganizationUnitId } from "@open-base/core/company/kernel/lib/workforce-id"
import { periodContainsDate, periodsOverlap } from "@open-base/core/lib/period/half-open-period"
import { parentMapHasCycle } from "@open-base/core/lib/period/parent-map-has-cycle"
import { OrganizationInvariantViolationValue } from "@open-base/core/company/organization/domain/values/organization-invariant-violation.value"
import { type OrganizationInvariantViolation } from "@open-base/core/company/organization/lib/organization-invariant"
import { periodsContainPeriod } from "@open-base/core/lib/period/periods-contain-period"

function findActiveOrganizationUnitOn(
  periods: readonly OrganizationUnitPeriod[],
  id: string,
  on: CalendarDate,
): OrganizationUnitPeriod | undefined {
  return periods.find(
    (period) =>
      period.organizationUnitId === id && !period.isVoid && periodContainsDate(period, on),
  )
}

function isValidOrganizationUnitText(value: string, maximumLength: number): boolean {
  return value.length >= 1 && value.length <= maximumLength && value.trim() === value
}

function listActiveOrganizationUnitPeriods(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
): ReadonlyArray<OrganizationUnitPeriod> {
  return periods.filter((period) => !period.isVoid)
}

function listOrganizationUnitBoundaryDates(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
): ReadonlyArray<CalendarDate> {
  return [
    ...new Set(
      periods.flatMap((period) => [
        period.startsOn,
        ...(period.endsOn === null ? [] : [period.endsOn]),
      ]),
    ),
  ].sort()
}

function organizationUnitHierarchyHasCycleAt(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
  date: CalendarDate,
): boolean {
  const parents = new Map<OrganizationUnitId, OrganizationUnitId>()
  for (const period of periods) {
    if (periodContainsDate(period, date) && period.parentOrganizationUnitId !== null) {
      parents.set(period.organizationUnitId, period.parentOrganizationUnitId)
    }
  }
  return parentMapHasCycle(parents)
}

function validateOrganizationUnitOverlaps(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
): OrganizationInvariantViolation | null {
  for (const entry of periods.entries()) {
    for (const right of periods.slice(entry[0] + 1)) {
      if (!periodsOverlap(entry[1], right)) continue
      if (entry[1].organizationUnitId === right.organizationUnitId) {
        return new OrganizationInvariantViolationValue({
          code: "organization_unit_overlap",
          message: "organization unit periods overlap",
        })
      }
      if (entry[1].code === right.code) {
        return new OrganizationInvariantViolationValue({
          code: "organization_code_overlap",
          message: "organization unit codes overlap",
        })
      }
      if (entry[1].kind === "COMPANY" && right.kind === "COMPANY") {
        return new OrganizationInvariantViolationValue({
          code: "organization_unit_overlap",
          message: "company root periods overlap",
        })
      }
    }
  }
  return null
}

function validateOrganizationUnitParents(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
): OrganizationInvariantViolation | null {
  for (const child of periods) {
    if (child.parentOrganizationUnitId === null) continue
    if (
      !periodsContainPeriod(
        periods.filter(
          (candidate) =>
            !candidate.isVoid && candidate.organizationUnitId === child.parentOrganizationUnitId,
        ),
        child,
      )
    ) {
      return new OrganizationInvariantViolationValue({
        code: "parent_not_active",
        message: "parent organization unit is not active for the full child period",
      })
    }
  }
  return null
}

function validateOrganizationUnitPeriods(
  periods: ReadonlyArray<OrganizationUnitPeriod>,
): OrganizationInvariantViolation | null {
  const periodIds = new Set<string>()

  for (const period of periods) {
    if (
      !Number.isSafeInteger(period.revision) ||
      period.revision < 1 ||
      !Number.isSafeInteger(period.recordedAt) ||
      period.recordedAt < 0 ||
      !CalendarDateValue.isValid(period.startsOn) ||
      (period.endsOn !== null &&
        (!CalendarDateValue.isValid(period.endsOn) || period.startsOn >= period.endsOn)) ||
      !isValidOrganizationUnitText(period.code, 64) ||
      !isValidOrganizationUnitText(period.officialName, 200) ||
      !organizationUnitKinds.includes(period.kind)
    ) {
      return new OrganizationInvariantViolationValue({
        code: "invalid_period",
        message: "organization unit period is not canonical",
      })
    }
    if (periodIds.has(period.periodId)) {
      return new OrganizationInvariantViolationValue({
        code: "duplicate_period",
        message: "organization snapshot contains more than one latest period version",
      })
    }
    periodIds.add(period.periodId)

    const parentIsValid =
      period.kind === "COMPANY"
        ? period.parentOrganizationUnitId === null
        : period.parentOrganizationUnitId !== null &&
          period.parentOrganizationUnitId !== period.organizationUnitId
    if (!parentIsValid) {
      return new OrganizationInvariantViolationValue({
        code: "invalid_parent",
        message: "organization unit has an invalid parent",
      })
    }
  }
  return null
}

export const organizationUnitPeriods = Object.freeze({
  findActiveOrganizationUnitOn,
  listActiveOrganizationUnitPeriods,
  listOrganizationUnitBoundaryDates,
  organizationUnitHierarchyHasCycleAt,
  validateOrganizationUnitOverlaps,
  validateOrganizationUnitParents,
  validateOrganizationUnitPeriods,
})

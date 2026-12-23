import { parentMapHasCycle } from "@open-base/core/lib/utils"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { OrganizationInvariantViolationValue } from "@open-base/core/company/organization/domain/values/organization-invariant-violation.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

type Props = Readonly<{
  revision: number
  asOf: CalendarDate
  units: ReadonlyArray<OrganizationUnitPeriodValue>
}>

/**
 * 組織単位の全有効期間を一つの整合した組織構造として扱う集約ルート。
 */
export class OrganizationStructureValue {
  readonly revision: number
  readonly asOf: CalendarDate
  readonly units: ReadonlyArray<OrganizationUnitPeriodValue>

  private static violation(
    code: OrganizationInvariantViolationValue["code"],
    message: string,
  ): OrganizationInvariantViolationValue {
    return new OrganizationInvariantViolationValue({ code, message })
  }

  private static isValidText(value: string, maxLength: number): boolean {
    return value.length > 0 && value.length <= maxLength && value.trim() === value
  }

  private static freezePeriod(period: OrganizationUnitPeriodValue): OrganizationUnitPeriodValue {
    return Object.freeze({ ...period })
  }

  private constructor(props: Props) {
    this.revision = props.revision
    this.asOf = props.asOf

    this.units = Object.freeze(
      props.units.map((period) => OrganizationStructureValue.freezePeriod(period)),
    )

    Object.freeze(this)
  }

  static restore(
    snapshot: Props,
  ): OrganizationStructureValue | OrganizationInvariantViolationValue {
    if (
      !Number.isSafeInteger(snapshot.revision) ||
      snapshot.revision < 0 ||
      !CalendarDateValue.isValid(snapshot.asOf)
    ) {
      return OrganizationStructureValue.violation(
        "invalid_snapshot",
        "organization snapshot is not canonical",
      )
    }

    const periodIds = new Set<string>()

    for (const period of snapshot.units) {
      if (
        !Number.isSafeInteger(period.revision) ||
        period.revision < 1 ||
        !Number.isSafeInteger(period.recordedAt) ||
        period.recordedAt < 0 ||
        !CalendarDateValue.isValid(period.startsOn) ||
        (period.endsOn !== null &&
          (!CalendarDateValue.isValid(period.endsOn) || period.startsOn >= period.endsOn)) ||
        !OrganizationStructureValue.isValidText(period.code, 64) ||
        !OrganizationStructureValue.isValidText(period.officialName, 200) ||
        !OrganizationUnitPeriodValue.isKind(period.kind)
      ) {
        return OrganizationStructureValue.violation(
          "invalid_period",
          "organization unit period is not canonical",
        )
      }

      if (periodIds.has(period.periodId)) {
        return OrganizationStructureValue.violation(
          "duplicate_period",
          "organization snapshot contains more than one latest period version",
        )
      }

      periodIds.add(period.periodId)

      const parentIsValid =
        period.kind === "COMPANY"
          ? period.parentOrganizationUnitId === null
          : period.parentOrganizationUnitId !== null &&
            period.parentOrganizationUnitId !== period.organizationUnitId

      if (!parentIsValid) {
        return OrganizationStructureValue.violation(
          "invalid_parent",
          "organization unit has an invalid parent",
        )
      }
    }

    const entity = new OrganizationStructureValue(snapshot)

    for (const entry of entity.activePeriods.entries()) {
      for (const right of entity.activePeriods.slice(entry[0] + 1)) {
        if (!new HalfOpenPeriod(entry[1]).overlaps(right)) {
          continue
        }

        if (entry[1].organizationUnitId === right.organizationUnitId) {
          return OrganizationStructureValue.violation(
            "organization_unit_overlap",
            "organization unit periods overlap",
          )
        }

        if (entry[1].code === right.code) {
          return OrganizationStructureValue.violation(
            "organization_code_overlap",
            "organization unit codes overlap",
          )
        }

        if (entry[1].kind === "COMPANY" && right.kind === "COMPANY") {
          return OrganizationStructureValue.violation(
            "organization_unit_overlap",
            "company root periods overlap",
          )
        }
      }
    }

    for (const child of entity.activePeriods) {
      if (child.parentOrganizationUnitId === null) {
        continue
      }

      if (
        !new HalfOpenPeriod(child).isCoveredBy(
          entity.activePeriods.filter(
            (candidate) => candidate.organizationUnitId === child.parentOrganizationUnitId,
          ),
        )
      ) {
        return OrganizationStructureValue.violation(
          "parent_not_active",
          "parent organization unit is not active for the full child period",
        )
      }
    }

    if (entity.boundaryDates.some((date) => entity.hasHierarchyCycleAt(date))) {
      return OrganizationStructureValue.violation(
        "hierarchy_cycle",
        "organization hierarchy contains a cycle",
      )
    }

    return entity
  }

  get activePeriods(): ReadonlyArray<OrganizationUnitPeriodValue> {
    return Object.freeze(this.units.filter((period) => !period.isVoid))
  }

  get boundaryDates(): ReadonlyArray<CalendarDate> {
    return Object.freeze(
      [
        ...new Set(
          this.activePeriods.flatMap((period) => [
            period.startsOn,
            ...(period.endsOn === null ? [] : [period.endsOn]),
          ]),
        ),
      ].sort(),
    )
  }

  private hasHierarchyCycleAt(date: CalendarDate): boolean {
    const parents = new Map<OrganizationUnitId, OrganizationUnitId>()

    for (const period of this.activePeriods) {
      if (
        new HalfOpenPeriod(period).containsDate(date) &&
        period.parentOrganizationUnitId !== null
      ) {
        parents.set(period.organizationUnitId, period.parentOrganizationUnitId)
      }
    }

    return parentMapHasCycle(parents)
  }
}

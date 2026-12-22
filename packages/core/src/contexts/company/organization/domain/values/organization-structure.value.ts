import { parentMapHasCycle } from "@open-base/core/lib/period/parent-map-has-cycle"
import { periodContainsDate, periodsOverlap } from "@open-base/core/lib/period/half-open-period"
import { periodsContainPeriod } from "@open-base/core/lib/period/periods-contain-period"
import type { WorkforcePeriodVersion } from "@open-base/core/company/organization/domain/entities/workforce-schedule.entity"
import type { OrganizationInvariantViolation } from "@open-base/core/company/organization/lib/organization-invariant"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/lib/workforce-id"

export type OrganizationUnitKind = (typeof OrganizationStructureValue.organizationUnitKinds)[number]

/**
 * OrgUnit identity に対する有効期間付きの名称・分類・親子関係。
 * 訂正は同じ periodId の新 revision、改組は新しい periodId として追記する。
 */
export type OrganizationUnitPeriod = WorkforcePeriodVersion &
  Readonly<{
    organizationUnitId: OrganizationUnitId
    code: string
    officialName: string
    kind: OrganizationUnitKind
    parentOrganizationUnitId: OrganizationUnitId | null
  }>

/** 一回のCompany組織解決で固定するOrgUnit projection。 */
export type OrganizationUnitSnapshot = Readonly<{
  revision: number
  asOf: CalendarDate
  units: ReadonlyArray<OrganizationUnitPeriod>
}>
type Props = OrganizationUnitSnapshot

/**
 * 組織単位の全有効期間を一つの整合した組織構造として扱う集約ルート。
 */
export class OrganizationStructureValue {
  static readonly organizationUnitKinds = [
    "COMPANY",
    "DIVISION",
    "DEPARTMENT",
    "TEAM",
    "OTHER",
  ] as const

  readonly revision: number
  readonly asOf: CalendarDate
  readonly units: ReadonlyArray<OrganizationUnitPeriod>

  private static violation(
    code: OrganizationInvariantViolation["code"],
    message: string,
  ): OrganizationInvariantViolation {
    return Object.freeze({ code, message })
  }

  private static isValidText(value: string, maxLength: number): boolean {
    return value.length > 0 && value.length <= maxLength && value.trim() === value
  }

  private static freezePeriod(period: OrganizationUnitPeriod): OrganizationUnitPeriod {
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
    snapshot: OrganizationUnitSnapshot,
  ): OrganizationStructureValue | OrganizationInvariantViolation {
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
        !OrganizationStructureValue.organizationUnitKinds.includes(period.kind)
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
    const activePeriods = entity.activePeriods
    for (const entry of activePeriods.entries()) {
      for (const right of activePeriods.slice(entry[0] + 1)) {
        if (!periodsOverlap(entry[1], right)) continue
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

    for (const child of activePeriods) {
      if (child.parentOrganizationUnitId === null) continue
      if (
        !periodsContainPeriod(
          activePeriods.filter(
            (candidate) => candidate.organizationUnitId === child.parentOrganizationUnitId,
          ),
          child,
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

  get activePeriods(): ReadonlyArray<OrganizationUnitPeriod> {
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

  containsUnitForPeriod(
    organizationUnitId: OrganizationUnitId,
    period: WorkforcePeriodVersion,
  ): boolean {
    return periodsContainPeriod(
      this.activePeriods.filter((unit) => unit.organizationUnitId === organizationUnitId),
      period,
    )
  }

  private hasHierarchyCycleAt(date: CalendarDate): boolean {
    const parents = new Map<OrganizationUnitId, OrganizationUnitId>()
    for (const period of this.activePeriods) {
      if (periodContainsDate(period, date) && period.parentOrganizationUnitId !== null) {
        parents.set(period.organizationUnitId, period.parentOrganizationUnitId)
      }
    }
    return parentMapHasCycle(parents)
  }
}

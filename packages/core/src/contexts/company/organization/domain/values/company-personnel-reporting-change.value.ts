import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Period = Readonly<{ startsOn: CalendarDate; endsOn: CalendarDate | null }>
type CreateProps = Readonly<{
  resourceId: string
  employeeId: string
  organizationUnitId: string
  history: ReadonlyArray<ResourceRevisionValue>
  basis: ReadonlyArray<ResourceRevisionValue>
  coverage: ReadonlyArray<Period>
  replacement?: Period & Readonly<{ managerEmployeeId: string | null }>
}>
type Props = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
}>

/** 発令が所有する指揮命令だけを訂正し、所属範囲外の期間と将来予約を区別する。 */
export class CompanyPersonnelReportingChangeValue {
  readonly resources: ReadonlyArray<ResourceRevisionValue>

  private constructor(props: Props) {
    this.resources = Object.freeze([...props.resources])
    Object.freeze(this)
  }

  static create(props: CreateProps): CompanyPersonnelReportingChangeValue | Error {
    const history = props.history.toSorted((left, right) => left.revision - right.revision)

    if (
      history.some(
        (resource, index) =>
          resource.revision !== index + 1 ||
          resource.type !== "reporting-relation" ||
          resource.id !== props.resourceId ||
          resource.organizationId !== COMPANY_DEFAULT_ORGANIZATION_ID ||
          resource.readText("employeeId") !== props.employeeId ||
          resource.readText("organizationUnitId") !== props.organizationUnitId,
      ) ||
      props.basis.some((resource) => !history.includes(resource))
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const periods = [
      ...history.map((resource) => ({
        startsOn: resource.effectiveFrom,
        endsOn: resource.effectiveTo,
      })),
      ...props.coverage,
      ...(props.replacement === undefined ? [] : [props.replacement]),
    ]

    const boundaries = [
      ...new Set(
        periods.flatMap((period) =>
          period.endsOn === null ? [period.startsOn] : [period.startsOn, period.endsOn],
        ),
      ),
    ].sort()

    const intervals: Array<{
      startsOn: CalendarDate
      endsOn: CalendarDate | null
      state: "active" | "void"
      manager: string
    }> = []

    for (const entry of boundaries.entries()) {
      const current = this.at(history, entry[1])
      const basis = this.at(props.basis, entry[1])
      const replacement = props.replacement

      const managerEmployeeId =
        replacement !== undefined && this.contains(replacement, entry[1])
          ? replacement.managerEmployeeId
          : basis?.state === "active" && basis.contains(entry[1])
            ? basis.readText("managerEmployeeId")
            : null

      const active =
        managerEmployeeId !== null &&
        props.coverage.some((period) => this.contains(period, entry[1]))

      const manager =
        managerEmployeeId ??
        current?.readText("managerEmployeeId") ??
        history[0]?.readText("managerEmployeeId")

      if (manager === undefined || manager === null) {
        continue
      }

      const state = active ? "active" : "void"
      const end = boundaries[entry[0] + 1] ?? null

      if (current === undefined && !active) {
        continue
      }

      const previous = intervals.at(-1)

      if (
        previous !== undefined &&
        previous.endsOn === entry[1] &&
        previous.state === state &&
        previous.manager === manager &&
        !history.some((resource) => resource.effectiveFrom === entry[1])
      ) {
        previous.endsOn = end
      } else {
        intervals.push({ startsOn: entry[1], endsOn: end, state, manager })
      }
    }

    const resources: ResourceRevisionValue[] = []

    for (const interval of intervals) {
      const date = interval.startsOn
      const end = interval.endsOn
      const state = interval.state
      const manager = interval.manager
      const current = this.at(history, date)

      if (
        current?.effectiveFrom === date &&
        current.effectiveTo === end &&
        current.state === state &&
        current.readText("managerEmployeeId") === manager
      ) {
        continue
      }

      const resource = ResourceRevisionValue.create({
        organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
        type: "reporting-relation",
        id: props.resourceId,
        revision: history.length + resources.length + 1,
        state,
        effectiveFrom: date,
        effectiveTo: end,
        attributes: {
          employeeId: props.employeeId,
          managerEmployeeId: manager,
          organizationUnitId: props.organizationUnitId,
        },
      })

      if (resource instanceof Error) {
        return resource
      }

      resources.push(resource)
    }

    return new CompanyPersonnelReportingChangeValue({ resources })
  }

  private static contains(period: Period, date: CalendarDate): boolean {
    return new HalfOpenPeriod(period).containsDate(date)
  }

  private static at(history: ReadonlyArray<ResourceRevisionValue>, date: CalendarDate) {
    return history
      .filter((resource) => resource.effectiveFrom <= date)
      .toSorted(
        (left, right) =>
          right.effectiveFrom.localeCompare(left.effectiveFrom) || right.revision - left.revision,
      )[0]
  }
}

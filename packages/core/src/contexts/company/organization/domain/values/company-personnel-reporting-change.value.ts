import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

type Period = Readonly<{ startsOn: CalendarDate; endsOn: CalendarDate | null }>
type CreateProps = Readonly<{
  resourceId: string
  employeeId: string
  organizationUnitId: string
  history: ReadonlyArray<ResourceRevisionValue>
  basis: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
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
          !new CompanyOrganizationIdValue({ id: resource.organizationId }).isDefault ||
          resource.readText("employeeId") !== props.employeeId ||
          resource.readText("organizationUnitId") !== props.organizationUnitId,
      ) ||
      props.basis.some((resource) => !history.includes(resource))
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const effective = CompanyResourceEffectivePeriodsValue.create({
      versions: history,
      corrections: props.corrections,
    })

    const basis = CompanyResourceEffectivePeriodsValue.create({
      versions: props.basis,
      corrections: props.corrections,
    })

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
      const current = effective.versionOn(entry[1])
      const source = basis.versionOn(entry[1])

      const managerEmployeeId =
        props.replacement !== undefined && this.contains(props.replacement, entry[1])
          ? props.replacement.managerEmployeeId
          : source?.state === "active" && source.contains(entry[1])
            ? source.readText("managerEmployeeId")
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
      const current = effective.versionOn(date)

      if (
        current?.effectiveFrom === date &&
        current.effectiveTo === end &&
        current.state === interval.state &&
        current.readText("managerEmployeeId") === interval.manager
      ) {
        continue
      }

      const resource = ResourceRevisionValue.create({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "reporting-relation",
        id: props.resourceId,
        revision: history.length + resources.length + 1,
        state: interval.state,
        effectiveFrom: date,
        effectiveTo: end,
        attributes: {
          employeeId: props.employeeId,
          managerEmployeeId: interval.manager,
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
}

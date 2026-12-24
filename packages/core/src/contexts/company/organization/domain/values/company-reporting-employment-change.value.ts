import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"

type Period = Readonly<{ startsOn: CalendarDate; endsOn: CalendarDate | null }>
type CreateProps = Readonly<{
  employeeId: string
  history: ReadonlyArray<ResourceRevisionValue>
  basis: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
  employments: ReadonlyArray<Period>
}>
type Props = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
}>

/** 雇用の変更に合わせて当事者の指揮命令を終了し、他の上長の予約と訂正前の履歴を保つ。 */
export class CompanyReportingEmploymentChangeValue {
  readonly resources: ReadonlyArray<ResourceRevisionValue>

  private constructor(props: Props) {
    this.resources = Object.freeze([...props.resources])
    Object.freeze(this)
  }

  static create(props: CreateProps): CompanyReportingEmploymentChangeValue | Error {
    const history = props.history.toSorted((left, right) => left.revision - right.revision)
    const first = history[0]

    if (
      first === undefined ||
      history.some(
        (resource, index) =>
          resource.type !== "reporting-relation" ||
          resource.id !== first.id ||
          resource.organizationId !== first.organizationId ||
          resource.revision !== index + 1,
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

    const dates = [
      ...new Set(
        [
          ...history.flatMap((resource) => [resource.effectiveFrom, resource.effectiveTo]),
          ...props.employments.flatMap((period) => [period.startsOn, period.endsOn]),
        ].filter((date) => date !== null),
      ),
    ].sort()

    const intervals: Array<
      Period & Readonly<{ source: ResourceRevisionValue; state: "active" | "void" }>
    > = []

    for (const entry of dates.entries()) {
      const source = basis.versionOn(entry[1])
      const current = effective.versionOn(entry[1])
      const reference = source ?? current

      if (reference === undefined) {
        continue
      }

      const involved =
        source?.readText("employeeId") === props.employeeId ||
        source?.readText("managerEmployeeId") === props.employeeId

      const active =
        source?.state === "active" &&
        source.contains(entry[1]) &&
        (!involved ||
          props.employments.some((period) => new HalfOpenPeriod(period).containsDate(entry[1])))

      const state = active ? "active" : "void"
      const previous = intervals.at(-1)
      const end = dates[entry[0] + 1] ?? null

      if (
        previous !== undefined &&
        previous.endsOn === entry[1] &&
        previous.source === reference &&
        previous.state === state &&
        !history.some((resource) => resource.effectiveFrom === entry[1])
      ) {
        intervals[intervals.length - 1] = { ...previous, endsOn: end }
      } else {
        intervals.push({ startsOn: entry[1], endsOn: end, source: reference, state })
      }
    }

    const resources: ResourceRevisionValue[] = []

    for (const interval of intervals) {
      const current = CompanyResourceEffectivePeriodsValue.create({
        versions: [...history, ...resources],
        corrections: props.corrections,
      }).versionOn(interval.startsOn)

      const active = current?.state === "active" && current.contains(interval.startsOn)

      if (interval.state === "void" && !active) {
        continue
      }

      if (
        interval.state === "active" &&
        active &&
        (current.effectiveTo === null ||
          (interval.endsOn !== null && interval.endsOn <= current.effectiveTo)) &&
        ["employeeId", "managerEmployeeId", "organizationUnitId"].every(
          (key) => current.readText(key) === interval.source.readText(key),
        )
      ) {
        continue
      }

      const resource = ResourceRevisionValue.create({
        ...interval.source.toProps(),
        revision: history.length + resources.length + 1,
        state: interval.state,
        effectiveFrom: interval.startsOn,
        effectiveTo: interval.endsOn,
      })

      if (resource instanceof Error) {
        return resource
      }

      resources.push(resource)
    }

    return new CompanyReportingEmploymentChangeValue({ resources })
  }
}

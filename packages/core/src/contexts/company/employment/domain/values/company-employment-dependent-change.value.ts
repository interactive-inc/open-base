import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

type CreateProps = Readonly<{
  employeeId: string
  history: ReadonlyArray<ResourceRevisionValue>
  basis: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
  schedule: LifecycleSchedule
}>
type Props = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
}>

/** 雇用と所属の終了に合わせて等級割当・任用・決裁資格を閉じ、将来の別任用と訂正元を保つ。 */
export class CompanyEmploymentDependentChangeValue {
  readonly resources: ReadonlyArray<ResourceRevisionValue>

  private constructor(props: Props) {
    this.resources = Object.freeze([...props.resources])
    Object.freeze(this)
  }

  static create(props: CreateProps): CompanyEmploymentDependentChangeValue | Error {
    const history = props.history.toSorted((left, right) => left.revision - right.revision)
    const first = history[0]

    if (
      first === undefined ||
      (first.type !== "office-assignment" &&
        first.type !== "grade-assignment" &&
        first.type !== "organizational-authority" &&
        first.type !== "responsibility-assignment" &&
        first.type !== "collective-body-membership") ||
      history.some(
        (resource, index) =>
          resource.type !== first.type ||
          resource.id !== first.id ||
          resource.organizationId !== first.organizationId ||
          resource.revision !== index + 1,
      ) ||
      props.basis.some((resource) => !history.includes(resource))
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (
      [...props.schedule.employments, ...props.schedule.assignments].some(
        (period) =>
          !CalendarDateValue.isValid(period.startsOn) ||
          (period.endsOn !== null &&
            (!CalendarDateValue.isValid(period.endsOn) || period.endsOn <= period.startsOn)),
      )
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const dates = [
      ...new Set(
        [
          ...history.flatMap((resource) => [resource.effectiveFrom, resource.effectiveTo]),
          ...props.schedule.employments.flatMap((period) => [period.startsOn, period.endsOn]),
          ...props.schedule.assignments.flatMap((period) => [period.startsOn, period.endsOn]),
        ]
          .filter((date) => date !== null)
          .map((date) => CalendarDateValue.restore(date)),
      ),
    ].sort()

    const basis = CompanyResourceEffectivePeriodsValue.create({
      versions: props.basis,
      corrections: props.corrections,
    })

    const resources: ResourceRevisionValue[] = []

    for (const entry of dates.entries()) {
      const source = basis.versionOn(entry[1])

      const current = CompanyResourceEffectivePeriodsValue.create({
        versions: [...history, ...resources],
        corrections: props.corrections,
      }).versionOn(entry[1])

      const reference = source ?? current

      if (reference === undefined) {
        continue
      }

      const employmentId = source?.readText("employmentId")

      const involved =
        source?.readText("employeeId") === props.employeeId ||
        (source?.type === "responsibility-assignment" &&
          source.readText("holderType") === "employee" &&
          source.readText("holderId") === props.employeeId)

      const employmentBound =
        source?.type === "office-assignment" ||
        source?.type === "grade-assignment" ||
        source?.type === "organizational-authority"

      const employed = props.schedule.employments.some(
        (period) =>
          !period.isVoid &&
          period.employeeId === props.employeeId &&
          (!employmentBound || period.employmentId === employmentId) &&
          new HalfOpenPeriod(period).containsDate(entry[1]),
      )

      const assigned =
        source?.type !== "organizational-authority" ||
        props.schedule.assignments.some(
          (period) =>
            !period.isVoid &&
            period.employeeId === props.employeeId &&
            period.employmentPeriodId === employmentId &&
            new HalfOpenPeriod(period).containsDate(entry[1]) &&
            (source.readText("scopeType") !== "organization-unit" ||
              period.organizationUnitId === source.readText("scopeId")),
        )

      const active =
        source?.state === "active" &&
        source.contains(entry[1]) &&
        (!involved || (employed && assigned))

      const state = active ? "active" : "void"
      const end = dates[entry[0] + 1] ?? null
      const wasActive = current?.state === "active" && current.contains(entry[1])

      if (!active && !wasActive) {
        continue
      }

      if (
        active &&
        wasActive &&
        (current.effectiveTo === null || (end !== null && end <= current.effectiveTo)) &&
        Object.keys(current.attributes).length === Object.keys(reference.attributes).length &&
        Object.keys(reference.attributes).every(
          (key) => current.attributes[key] === reference.attributes[key],
        )
      ) {
        continue
      }

      const resource = ResourceRevisionValue.create({
        organizationId: reference.organizationId,
        type: reference.type,
        id: reference.id,
        revision: history.length + resources.length + 1,
        state,
        effectiveFrom: entry[1],
        effectiveTo: end,
        attributes: reference.attributes,
      })

      if (resource instanceof Error) {
        return resource
      }

      resources.push(resource)
    }

    return new CompanyEmploymentDependentChangeValue({ resources })
  }
}

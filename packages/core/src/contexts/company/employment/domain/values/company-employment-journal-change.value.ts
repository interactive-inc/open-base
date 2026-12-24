import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceEffectiveHistoryValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-history.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type CreateProps = Readonly<{
  organizationId: string
  history: ReadonlyArray<CompanyResourceDraft & Readonly<{ correctsRevision?: number | null }>>
  employment: LifecycleSchedule["employments"][number]
  statuses: ReadonlyArray<LifecycleSchedule["statuses"][number]>
  initialAttributes: CompanyResourceDraft["attributes"]
  correctingStartRevision?: number
}>
type Props = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
}>

/** 訂正後の期間と既存の発効境界を突き合わせ、公開雇用の変更点だけを追記する。 */
export class CompanyEmploymentJournalChangeValue {
  readonly resources: ReadonlyArray<ResourceRevisionValue>

  private constructor(props: Props) {
    this.resources = Object.freeze([...props.resources])
    Object.freeze(this)
  }

  static create(
    props: CreateProps,
  ): CompanyEmploymentJournalChangeValue | CompanyResourceValidationError {
    if (
      !CalendarDateValue.isValid(props.employment.startsOn) ||
      (props.employment.endsOn !== null &&
        (!CalendarDateValue.isValid(props.employment.endsOn) ||
          props.employment.endsOn <= props.employment.startsOn)) ||
      props.statuses.some(
        (period) =>
          !CalendarDateValue.isValid(period.startsOn) ||
          (period.endsOn !== null &&
            (!CalendarDateValue.isValid(period.endsOn) || period.endsOn <= period.startsOn)),
      )
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const history = props.history.toSorted((left, right) => left.revision - right.revision)

    if (
      history.some(
        (resource, index) =>
          resource.revision !== index + 1 ||
          resource.organizationId !== props.organizationId ||
          resource.type !== "employment" ||
          resource.id !== props.employment.employmentId ||
          resource.attributes["employeeId"] !== props.employment.employeeId,
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const effective = CompanyResourceEffectiveHistoryValue.create(history)

    if (effective instanceof Error) {
      return effective
    }

    const currentHistory = effective.resources.map((resource) => resource.toProps())

    if (props.correctingStartRevision !== undefined) {
      const firstActive = currentHistory
        .filter((resource) => resource.state === "active")
        .toSorted((left, right) => left.effectiveFrom.localeCompare(right.effectiveFrom))[0]

      if (
        firstActive === undefined ||
        firstActive.revision !== props.correctingStartRevision ||
        firstActive.effectiveFrom === props.employment.startsOn
      ) {
        return new CompanyResourceValidationError("invalid_resource")
      }
    }

    const statuses = props.statuses.filter(
      (period) => !period.isVoid && period.employmentPeriodId === props.employment.employmentId,
    )

    if (
      statuses.some(
        (period) =>
          period.employeeId !== props.employment.employeeId ||
          period.startsOn < props.employment.startsOn ||
          (props.employment.endsOn !== null &&
            (period.endsOn === null || period.endsOn > props.employment.endsOn)),
      )
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const boundaries = [
      ...new Set([
        props.employment.startsOn,
        ...currentHistory.map((resource) => resource.effectiveFrom),
        ...statuses.map((period) => period.startsOn),
        ...[
          props.employment.endsOn,
          ...currentHistory.map((resource) => resource.effectiveTo),
          ...statuses.map((period) => period.endsOn),
        ].filter((date): date is string => date !== null),
      ]),
    ].sort()

    const changes: ResourceRevisionValue[] = []
    let revision = history.length

    for (const entry of boundaries.entries()) {
      const current = currentHistory
        .filter((resource) => resource.effectiveFrom <= entry[1])
        .toSorted(
          (left, right) =>
            right.effectiveFrom.localeCompare(left.effectiveFrom) || right.revision - left.revision,
        )[0]

      const attributes =
        current?.attributes ?? currentHistory[0]?.attributes ?? props.initialAttributes

      const containsEmployment =
        !props.employment.isVoid && new HalfOpenPeriod(props.employment).containsDate(entry[1])

      const currentStatuses = statuses.filter((period) =>
        new HalfOpenPeriod(period).containsDate(entry[1]),
      )

      if (containsEmployment && currentStatuses.length !== 1) {
        return new CompanyResourceValidationError("invalid_period")
      }

      const isVoid = props.employment.isVoid || entry[1] < props.employment.startsOn
      const next = boundaries[entry[0] + 1] ?? null
      const state = isVoid ? "void" : "active"

      const nextAttributes = {
        ...attributes,
        employeeId: props.employment.employeeId,
        status: containsEmployment
          ? currentStatuses[0]?.status === "leave"
            ? "ON_LEAVE"
            : "ACTIVE"
          : "TERMINATED",
      }

      const beforeJson = CanonicalSystemJsonValue.create(current?.attributes ?? null)
      const afterJson = CanonicalSystemJsonValue.create(nextAttributes)

      if (beforeJson instanceof Error || afterJson instanceof Error) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      // 開始日の訂正は、直した後の開始日の版を必ず足す。同じ日の版が既にあっても、どの版が訂正かを残す。
      const isCorrectedStart =
        props.correctingStartRevision !== undefined && entry[1] === props.employment.startsOn

      if (
        !isCorrectedStart &&
        current?.effectiveFrom === entry[1] &&
        current.revision !== props.correctingStartRevision &&
        current.effectiveTo === next &&
        current.state === state &&
        beforeJson.toString() === afterJson.toString()
      ) {
        continue
      }

      const resource = ResourceRevisionValue.create({
        organizationId: props.organizationId,
        type: "employment",
        id: props.employment.employmentId,
        revision: ++revision,
        state,
        effectiveFrom: CalendarDateValue.restore(entry[1]),
        effectiveTo: next === null ? null : CalendarDateValue.restore(next),
        attributes: nextAttributes,
      })

      if (resource instanceof Error) {
        return resource
      }

      changes.push(resource)
    }

    return new CompanyEmploymentJournalChangeValue({ resources: changes })
  }
}

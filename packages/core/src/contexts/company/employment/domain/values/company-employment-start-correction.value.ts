import { EmploymentChangeScheduleValue } from "@open-base/core/company/employment/domain/values/employment-change-schedule.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"

type HistoricalEmployment = CompanyResourceDraft & Readonly<{ correctsRevision?: number | null }>
type Props = Readonly<{
  resources: ReadonlyArray<CompanyResourceDraft>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

/** 確認済みの開始revisionと全雇用履歴から、追記する訂正だけを計画する。 */
export class CompanyEmploymentStartCorrectionValue {
  readonly resources: ReadonlyArray<CompanyResourceDraft>
  readonly corrections: ReadonlyArray<CompanyResourceCorrection>

  private constructor(props: Props) {
    this.resources = Object.freeze([...props.resources])
    this.corrections = Object.freeze([...props.corrections])
    Object.freeze(this)
  }

  static create(
    input: Readonly<{
      history: ReadonlyArray<HistoricalEmployment>
      correctsRevision: number
      startsOn: CalendarDate
    }>,
  ): CompanyEmploymentStartCorrectionValue | CompanyResourceValidationError {
    if (
      !CalendarDateValue.isValid(input.startsOn) ||
      !Number.isSafeInteger(input.correctsRevision)
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const resolved = CompanyEmploymentResourceTimelineValue.resolve(input.history)

    if (resolved instanceof Error) {
      return resolved
    }

    const timeline = resolved.timeline
    const expectedPeriods = resolved.status.moveStart(input.startsOn)

    if (expectedPeriods === null) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const target = resolved.status.startTarget(timeline.revision)

    if (target === null || target.correctsRevision !== input.correctsRevision) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const firstActive = input.history.find(
      (resource) => resource.revision === target.correctsRevision,
    )

    if (firstActive === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const schedule = EmploymentChangeScheduleValue.create({
      employment: { startsOn: input.startsOn, endsOn: timeline.endsOn, isVoid: false },
      versions: resolved.effective,
      statuses: expectedPeriods,
    })

    if (schedule === null) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const resources: CompanyResourceDraft[] = []

    for (const entry of schedule.entries) {
      const resource: CompanyResourceDraft = {
        organizationId: timeline.organizationId,
        type: "employment",
        id: timeline.employmentId,
        revision: timeline.revision + resources.length + 1,
        state: entry.state,
        effectiveFrom: entry.effectiveFrom,
        effectiveTo: entry.effectiveTo,
        attributes: {
          ...(entry.current?.attributes ?? firstActive.attributes),
          status: entry.status,
        },
      }

      // 直した後の開始日の版は、同じ日の版が既にあっても必ず足す。どの版が訂正かを残すため。
      if (
        entry.effectiveFrom === input.startsOn ||
        entry.current === undefined ||
        entry.current.revision === input.correctsRevision ||
        entry.current.effectiveFrom !== entry.effectiveFrom ||
        entry.current.effectiveTo !== resource.effectiveTo ||
        entry.current.state !== resource.state ||
        entry.current.attributes["status"] !== resource.attributes["status"]
      ) {
        resources.push(resource)
      }
    }

    // 直した後の開始日より前に残る版の取消も、同じ訂正の一部にする。訂正でない取消は、使用中の雇用では断られる。
    const corrections = resources
      .filter(
        (resource) =>
          resource.effectiveFrom === timeline.startsOn || resource.effectiveFrom <= input.startsOn,
      )
      .map((resource) => ({
        type: "employment" as const,
        id: resource.id,
        revision: resource.revision,
        correctsRevision: input.correctsRevision,
      }))

    if (
      !resources.some((resource) => resource.effectiveFrom === timeline.startsOn) ||
      !resources.some((resource) => resource.effectiveFrom === input.startsOn)
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const correctedRevisions = new Set(corrections.map((correction) => correction.revision))

    const correctedHistory = [
      ...input.history,
      ...resources.map((resource) => ({
        ...resource,
        correctsRevision: correctedRevisions.has(resource.revision) ? input.correctsRevision : null,
      })),
    ]

    const after = CompanyEmploymentResourceTimelineValue.create(correctedHistory)

    if (
      after instanceof Error ||
      after.startsOn !== input.startsOn ||
      after.endsOn !== timeline.endsOn ||
      after.employmentType !== timeline.employmentType ||
      JSON.stringify(after.periods) !== JSON.stringify(expectedPeriods)
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    return new CompanyEmploymentStartCorrectionValue({ resources, corrections })
  }
}

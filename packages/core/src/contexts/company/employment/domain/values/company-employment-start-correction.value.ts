import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyResourceEffectiveHistoryValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-history.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import { CompanyEmploymentStartCorrectionTargetValue } from "@open-base/core/company/employment/domain/values/company-employment-start-correction-target.value"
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

    const timeline = CompanyEmploymentResourceTimelineValue.create(input.history)

    if (timeline instanceof Error) {
      return timeline
    }

    const firstPeriod = timeline.periods[0]

    if (
      firstPeriod === undefined ||
      timeline.startsOn === input.startsOn ||
      (firstPeriod.endsOn !== null && input.startsOn >= firstPeriod.endsOn) ||
      (timeline.endsOn !== null && input.startsOn >= timeline.endsOn)
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const target = CompanyEmploymentStartCorrectionTargetValue.create(input.history)

    if (
      target instanceof Error ||
      target.correctsRevision !== input.correctsRevision ||
      target.startsOn !== timeline.startsOn
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const firstActive = input.history.find(
      (resource) => resource.revision === target.correctsRevision,
    )

    if (firstActive === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const effective = CompanyResourceEffectiveHistoryValue.create(input.history)

    if (effective instanceof Error) {
      return effective
    }

    const expectedPeriods = timeline.periods.map((period, index) => ({
      startsOn: index === 0 ? input.startsOn : period.startsOn,
      endsOn: period.endsOn,
      status: period.status,
    }))

    const dates = [
      ...new Set([
        input.startsOn,
        ...effective.resources.flatMap((resource) =>
          resource.effectiveTo === null
            ? [resource.effectiveFrom]
            : [resource.effectiveFrom, resource.effectiveTo],
        ),
      ]),
    ].toSorted()

    const resources: CompanyResourceDraft[] = []

    for (const entry of dates.entries()) {
      const current = effective.resources
        .filter((resource) => resource.effectiveFrom <= entry[1])
        .toSorted((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom))[0]

      const period = expectedPeriods.find((candidate) =>
        new HalfOpenPeriod(candidate).containsDate(entry[1]),
      )

      const resource: CompanyResourceDraft = {
        organizationId: timeline.organizationId,
        type: "employment",
        id: timeline.employmentId,
        revision: timeline.revision + resources.length + 1,
        state: entry[1] < input.startsOn ? "void" : "active",
        effectiveFrom: entry[1],
        effectiveTo: dates[entry[0] + 1] ?? null,
        attributes: {
          ...(current?.attributes ?? firstActive.attributes),
          status:
            period === undefined ? "TERMINATED" : period.status === "leave" ? "ON_LEAVE" : "ACTIVE",
        },
      }

      // 直した後の開始日の版は、同じ日の版が既にあっても必ず足す。どの版が訂正かを残すため。
      if (
        entry[1] === input.startsOn ||
        current === undefined ||
        current.revision === input.correctsRevision ||
        current.effectiveFrom !== entry[1] ||
        current.effectiveTo !== resource.effectiveTo ||
        current.state !== resource.state ||
        current.attributes["status"] !== resource.attributes["status"]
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

    const correctedHistory = [
      ...input.history,
      ...resources.map((resource) => ({
        ...resource,
        correctsRevision: corrections.some(
          (correction) => correction.revision === resource.revision,
        )
          ? input.correctsRevision
          : null,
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

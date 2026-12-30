import { EmploymentMovementCountsValue } from "@open-base/core/company/employment/domain/values/employment-movement-counts.value"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type Period = Readonly<{ startsOn: string; endsOn: string | null }>
type HistoricalEmployment = CompanyResourceDraft & Readonly<{ correctsRevision: number | null }>
type CreateProps = Readonly<{
  histories: ReadonlyArray<ReadonlyArray<HistoricalEmployment>>
  from: string
  through: string
}>
type Props = Readonly<{
  joinCount: number
  retireCount: number
}>

/** 確認済み雇用履歴の連続在籍を数え、兼務・契約更新を入退社として重複計上しない。 */
export class CompanyEmploymentMovementsValue {
  readonly joinCount: number
  readonly retireCount: number
  private constructor(props: Props) {
    this.joinCount = props.joinCount
    this.retireCount = props.retireCount
    Object.freeze(this)
  }

  static create(
    props: CreateProps,
  ): CompanyEmploymentMovementsValue | CompanyResourceValidationError {
    if (
      !CalendarDateValue.isValid(props.from) ||
      !CalendarDateValue.isValid(props.through) ||
      props.from > props.through
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const periodsByEmployee = new Map<string, Period[]>()

    for (const history of props.histories) {
      const timeline = CompanyEmploymentResourceTimelineValue.create(history)

      if (timeline instanceof Error) {
        return timeline
      }

      if (timeline.startsOn === null) {
        continue
      }

      const key = JSON.stringify([timeline.organizationId, timeline.employeeId])
      const periods = periodsByEmployee.get(key) ?? []

      periods.push({ startsOn: timeline.startsOn, endsOn: timeline.endsOn })
      periodsByEmployee.set(key, periods)
    }

    return new CompanyEmploymentMovementsValue(
      new EmploymentMovementCountsValue({
        from: props.from,
        through: props.through,
        periodsByEmployee: periodsByEmployee.values(),
      }),
    )
  }
}

import { EmploymentStatusPeriodsValue } from "@open-base/core/company/employment/domain/values/employment-status-periods.value"
import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyResourceEffectiveHistoryValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-history.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type StatusPeriod = Readonly<{
  startsOn: CalendarDate
  endsOn: CalendarDate | null
  status: "active" | "leave"
}>
type Props = Readonly<{
  organizationId: string
  employmentId: string
  employeeId: string
  employmentType: EmploymentTypeValue["type"]
  revision: number
  periods: ReadonlyArray<StatusPeriod>
}>

/** 版付き雇用の全履歴を、一つの連続した雇用と在籍状態の半開期間へ変換する。 */
export class CompanyEmploymentResourceTimelineValue {
  readonly organizationId: string
  readonly employmentId: string
  readonly employeeId: string
  readonly employmentType: EmploymentTypeValue["type"]
  readonly revision: number
  readonly periods: ReadonlyArray<StatusPeriod>

  private constructor(props: Props) {
    this.organizationId = props.organizationId
    this.employmentId = props.employmentId
    this.employeeId = props.employeeId
    this.employmentType = props.employmentType
    this.revision = props.revision
    this.periods = props.periods
    Object.freeze(this)
  }

  static create(
    history: ReadonlyArray<CompanyResourceDraft>,
  ): CompanyEmploymentResourceTimelineValue | CompanyResourceValidationError {
    const resolved = CompanyEmploymentResourceTimelineValue.resolve(history)

    return resolved instanceof Error ? resolved : resolved.timeline
  }

  /** 訂正に必要な明細と期間を、同じ版の検証結果から取り出す。 */
  static resolve(history: ReadonlyArray<CompanyResourceDraft>):
    | Readonly<{
        timeline: CompanyEmploymentResourceTimelineValue
        status: EmploymentStatusPeriodsValue<CalendarDate>
        effective: CompanyResourceEffectiveHistoryValue["resources"]
      }>
    | CompanyResourceValidationError {
    const revisions = history.toSorted((left, right) => left.revision - right.revision)
    const first = revisions[0]

    if (first === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const employeeId = first.attributes["employeeId"]
    // 決まりの値を求めるのは最も新しい版だけにする。取り込んだ古い版が決まりの外でも、次の版で直せる。
    const employmentType = revisions.at(-1)?.attributes["employmentType"]

    if (typeof employeeId !== "string" || !EmploymentTypeValue.isType(employmentType)) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    for (const entry of revisions.entries()) {
      const resource = entry[1]

      if (
        resource.type !== "employment" ||
        resource.organizationId !== first.organizationId ||
        resource.id !== first.id ||
        resource.attributes["employeeId"] !== employeeId
      ) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      if (resource.revision !== entry[0] + 1) {
        return new CompanyResourceValidationError("invalid_revision")
      }
    }

    const confirmed = CompanyResourceEffectiveHistoryValue.create(revisions)

    if (confirmed instanceof Error) {
      return confirmed
    }

    const effective = confirmed.resources.toSorted((left, right) =>
      left.effectiveFrom.localeCompare(right.effectiveFrom),
    )

    const status = EmploymentStatusPeriodsValue.create(effective)

    if (status instanceof Error) {
      return status
    }

    const timeline = new CompanyEmploymentResourceTimelineValue({
      organizationId: first.organizationId,
      employmentId: first.id,
      employeeId,
      employmentType,
      revision: revisions.length,
      periods: status.periods,
    })

    return { timeline, status, effective }
  }

  get startsOn(): CalendarDate | null {
    return this.periods[0]?.startsOn ?? null
  }

  get endsOn(): CalendarDate | null {
    return this.periods.at(-1)?.endsOn ?? null
  }
}

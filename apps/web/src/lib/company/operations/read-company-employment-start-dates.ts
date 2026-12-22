import { createContext } from "@open-base/core/lib/database/create-context"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import { CompanyEmploymentResourceHistoryAdapter } from "@open-base/core/company/employment/infrastructure/adapters/employee/company-employment-resource-history.adapter"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"

/** 訂正後の雇用履歴から、指定した会社版における各雇用の開始日を一括取得する。 */
export async function readCompanyEmploymentStartDates(
  input: Readonly<{
    database: D1Database
    organizationId: string
    employmentIds: ReadonlyArray<string>
    organizationRevision: number
    /** 一覧用。有効な期間の無い雇用だけを記録して除き、ほかの読み取り失敗は返す。 */
    omitEmptyEmployments?: boolean
  }>,
): Promise<ReadonlyMap<string, CalendarDate> | Error> {
  const employmentIds = [...new Set(input.employmentIds)]
  if (
    !ResourceRevisionValue.isIdentifier(input.organizationId) ||
    employmentIds.length < 1 ||
    employmentIds.length > 100 ||
    !employmentIds.every((id) => ResourceRevisionValue.isIdentifier(id))
  ) {
    return new Error("Invalid Company employment start date query")
  }
  const histories = await new CompanyEmploymentResourceHistoryAdapter(
    createContext(input.database),
  ).readMany({
    organizationId: input.organizationId,
    employmentIds,
    organizationRevision: input.organizationRevision,
  })
  if (histories instanceof Error) {
    return histories
  }

  const startsOnByEmployment = new Map<string, CalendarDate>()
  for (const employmentId of employmentIds) {
    const history = histories.get(employmentId)
    if (history === undefined) {
      return new Error("Company employment history is unavailable")
    }
    const timeline = CompanyEmploymentResourceTimelineValue.create(history)
    if (
      input.omitEmptyEmployments === true &&
      ((timeline instanceof CompanyResourceValidationError &&
        timeline.code === "invalid_retirement_period") ||
        (!(timeline instanceof Error) && timeline.startsOn === null))
    ) {
      console.warn("Company employment omitted because it has no valid period")
      continue
    }
    if (timeline instanceof Error) {
      return timeline
    }
    if (timeline.startsOn === null) {
      return new Error("Company employment start is unavailable")
    }
    startsOnByEmployment.set(employmentId, timeline.startsOn)
  }
  return startsOnByEmployment
}

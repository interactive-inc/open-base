import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { companyOfficerAttributesSchema } from "@open-base/core/company/kernel/domain/definitions/company-officer-attributes.definition"
import { nextCalendarDate } from "@open-base/core/company/kernel/domain/definitions/next-calendar-date.definition"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { periodContainsDate } from "@open-base/core/lib/period/half-open-period"

/**
 * 任期の版の期間と属性が食い違わないかを確かめる。期間は就任の日を含み、退任の日の翌日を含まない半開区間とする。
 * 選任の日は就任の日より後にせず、退任の日を持つ版だけが期間の終わりを持ち、その終わりは退任の日の翌日にする。
 * 任期満了の予定の日は就任の日より前にしない。取り消す版は属性の形だけを確かめる。
 */
export function validateOfficerTerm(
  resource: ResourceRevisionValue,
): CompanyResourceValidationError | null {
  if (resource.type !== "officer") return new CompanyResourceValidationError("invalid_change")
  const attributes = companyOfficerAttributesSchema.safeParse(resource.attributes)
  if (!attributes.success) return new CompanyResourceValidationError("invalid_officer_term")
  if (resource.state === "void") return null
  const term = { startsOn: resource.effectiveFrom, endsOn: resource.effectiveTo }
  const { appointedOn, scheduledEndOn, endedOn } = attributes.data
  if (appointedOn > term.startsOn) return new CompanyResourceValidationError("invalid_officer_term")
  if (scheduledEndOn !== null && scheduledEndOn < term.startsOn)
    return new CompanyResourceValidationError("invalid_officer_term")
  if (endedOn === null)
    return term.endsOn === null ? null : new CompanyResourceValidationError("invalid_officer_term")
  const endsOn = nextCalendarDate(endedOn)
  if (endsOn instanceof Error || term.endsOn !== endsOn || !periodContainsDate(term, endedOn))
    return new CompanyResourceValidationError("invalid_officer_term")
  return null
}

import { IdentityStartPlanValue } from "@open-base/core/company/workforce/domain/values/identity-start-plan.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyResourceEffectiveHistoryValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-history.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"

type HistoricalIdentity = CompanyResourceDraft & Readonly<{ correctsRevision?: number | null }>
type Props = Readonly<{
  resources: ReadonlyArray<CompanyResourceDraft>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

/** 確認済みの入社日より後に始まる Person / Employee の初期期間を、追記で拡張する。 */
export class CompanyWorkforceIdentityStartCorrectionValue {
  readonly resources: ReadonlyArray<CompanyResourceDraft>
  readonly corrections: ReadonlyArray<CompanyResourceCorrection>

  private constructor(props: Props) {
    this.resources = props.resources
    this.corrections = props.corrections
    Object.freeze(this)
  }

  static create(
    history: ReadonlyArray<HistoricalIdentity>,
    startsOn: CalendarDate,
  ): CompanyWorkforceIdentityStartCorrectionValue | CompanyResourceValidationError {
    if (!IdentityStartPlanValue.isIdentityHistory(history)) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const effective = CompanyResourceEffectiveHistoryValue.create(history)

    if (effective instanceof Error) {
      return effective
    }

    const plan = IdentityStartPlanValue.create({
      effective: effective.resources,
      previousRevision: history.length,
      startsOn,
    })

    if (plan instanceof Error) {
      return plan
    }

    if (plan.resources.length > 0) {
      const after = CompanyResourceEffectiveHistoryValue.create([
        ...history,
        ...plan.resources.map((resource, index) => ({
          ...resource,
          correctsRevision: plan.corrections[index]?.correctsRevision,
        })),
      ])

      if (after instanceof Error || !plan.matches(after.resources)) {
        return new CompanyResourceValidationError("invalid_resource")
      }
    }

    return new CompanyWorkforceIdentityStartCorrectionValue(plan)
  }
}

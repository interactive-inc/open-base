import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyEmploymentResourceTimelineValue } from "@open-base/core/company/employment/domain/values/company-employment-resource-timeline.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type HistoricalEmployment = CompanyResourceDraft & Readonly<{ correctsRevision?: number | null }>
type Props = Readonly<{
  startsOn: string
  correctsRevision: number
  latestRevision: number
}>

/** 有効な雇用開始境界と、それを記録した訂正元revisionを履歴から特定する。 */
export class CompanyEmploymentStartCorrectionTargetValue {
  readonly startsOn: string
  readonly correctsRevision: number
  readonly latestRevision: number

  private constructor(props: Props) {
    this.startsOn = props.startsOn
    this.correctsRevision = props.correctsRevision
    this.latestRevision = props.latestRevision
    Object.freeze(this)
  }

  static create(
    history: ReadonlyArray<HistoricalEmployment>,
  ): CompanyEmploymentStartCorrectionTargetValue | CompanyResourceValidationError {
    const resolved = CompanyEmploymentResourceTimelineValue.resolve(history)

    if (resolved instanceof Error) {
      return resolved
    }

    const target = resolved.status.startTarget(resolved.timeline.revision)

    if (target === null) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    return new CompanyEmploymentStartCorrectionTargetValue(target)
  }
}

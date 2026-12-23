import { ConflictError } from "@open-base/core/lib/errors"
import type { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"

/** 直前の版のうち、版を足せるかの判断に使う項目。 */
type PreviousTargetProbability = Readonly<{
  id: string
  expected_revision: number
  starts_on: string
  ends_on: string
}>

type Props = Readonly<{
  id: string
  expectedRevision: number
  startsOn: string
  endsOn: string
  rates: { lead: number; qualified: number; negotiating: number }
  action: "define" | "revise"
  reason: string | undefined
}>

/** 期間の確度の版。最初の版で定義し、後の版で改定する。期間は変えない。 */
export class TargetProbabilityEntity {
  readonly id
  readonly expectedRevision
  readonly startsOn
  readonly endsOn
  readonly rates
  readonly action
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.rates = props.rates
    this.action = props.action
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: PreviousTargetProbability | null,
    next: TargetProbabilityChangeValue,
  ): TargetProbabilityEntity | ConflictError {
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("target_probability_revision_conflict")
    }

    if (
      (previous === null) !== (next.action === "define") ||
      (previous !== null &&
        (previous.id !== next.id ||
          previous.starts_on !== next.starts_on ||
          previous.ends_on !== next.ends_on))
    ) {
      return new ConflictError("invalid_target_probability_transition")
    }

    return new TargetProbabilityEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      startsOn: next.starts_on,
      endsOn: next.ends_on,
      rates: next.rates,
      action: next.action,
      reason: next.reason,
    })
  }
}

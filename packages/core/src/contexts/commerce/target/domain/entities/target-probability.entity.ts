import {
  type TargetProbabilityCommand,
  TargetChangeValue,
} from "@open-base/core/commerce/target/domain/values/target-change.value"

export const targetProbabilityRecordSchema = TargetChangeValue.probabilityCommandSchema
export type TargetProbabilityRecord = TargetProbabilityCommand

export type TargetProbabilityFailure =
  | "target_probability_revision_conflict"
  | "invalid_target_probability_transition"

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
    previous: TargetProbabilityRecord | null,
    input: TargetProbabilityCommand,
  ): TargetProbabilityEntity | TargetProbabilityFailure {
    const next = TargetChangeValue.probabilityCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "target_probability_revision_conflict"
    if (
      (previous === null) !== (next.action === "define") ||
      (previous !== null &&
        (previous.id !== next.id ||
          previous.starts_on !== next.starts_on ||
          previous.ends_on !== next.ends_on))
    )
      return "invalid_target_probability_transition"
    const fields: Readonly<TargetProbabilityRecord> = Object.freeze({ ...next })
    return new TargetProbabilityEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      startsOn: fields.starts_on,
      endsOn: fields.ends_on,
      rates: fields.rates,
      action: fields.action,
      reason: fields.reason,
    })
  }
}

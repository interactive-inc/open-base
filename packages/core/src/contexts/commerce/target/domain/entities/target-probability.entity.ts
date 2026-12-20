import {
  targetProbabilityCommandSchema,
  type TargetProbabilityCommand,
} from "@open-base/core/commerce/target/domain/target-command"

export const targetProbabilityRecordSchema = targetProbabilityCommandSchema
export type TargetProbabilityRecord = TargetProbabilityCommand

export type TargetProbabilityFailure =
  | "target_probability_revision_conflict"
  | "invalid_target_probability_transition"

/** 期間の確度の版。最初の版で定義し、後の版で改定する。期間は変えない。 */
export class TargetProbabilityEntity {
  private constructor(readonly record: Readonly<TargetProbabilityRecord>) {
    Object.freeze(this)
  }

  static change(
    previous: TargetProbabilityRecord | null,
    input: TargetProbabilityCommand,
  ): TargetProbabilityEntity | TargetProbabilityFailure {
    const next = targetProbabilityCommandSchema.parse(input)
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
    return new TargetProbabilityEntity(Object.freeze({ ...next }))
  }
}

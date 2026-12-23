import { ConflictError } from "@open-base/core/lib/errors"
import type { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"

type Props = Readonly<{ version: TargetProbabilityChangeValue }>

/** 期間の確度の版。最初の版で定義し、後の版で改定する。期間は変えない。 */
export class TargetProbabilityEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: TargetProbabilityChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("target_probability_revision_conflict")
    }

    if (command.action !== "define") {
      return new ConflictError("invalid_target_probability_transition")
    }

    return new TargetProbabilityEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: TargetProbabilityChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("target_probability_revision_conflict")
    }

    if (
      command.action === "define" ||
      command.id !== this.id ||
      command.starts_on !== this.version.starts_on ||
      command.ends_on !== this.version.ends_on
    ) {
      return new ConflictError("invalid_target_probability_transition")
    }

    return new TargetProbabilityEntity({ version: command })
  }
}

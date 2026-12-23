import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ObjectiveIndicatorValue
}>

/**
 * 指標の定義と目標値の版。定義、単位、測り方、桁数、目標値を改定の版で足し、前の版は変えない。測る目標は変えない。
 * 廃止した指標には版を足さず、廃止は内容を変えない。
 */
export class ObjectiveIndicatorEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(command: ObjectiveIndicatorValue): ObjectiveIndicatorEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("objective_indicator_revision_conflict")
    }

    if (command.action !== "define") {
      return new ConflictError("invalid_objective_indicator_transition")
    }

    return new ObjectiveIndicatorEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.action === "retire" ? "retired" : "active"
  }

  change(command: ObjectiveIndicatorValue): ObjectiveIndicatorEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("objective_indicator_revision_conflict")
    }

    if (this.status === "retired") {
      return new ConflictError("objective_indicator_retired")
    }

    if (
      command.id !== this.id ||
      command.objective_id !== this.version.objective_id ||
      command.action === "define"
    ) {
      return new ConflictError("invalid_objective_indicator_transition")
    }

    if (command.action === "retire" && !command.hasSameDefinition(this.version)) {
      return new ConflictError("invalid_objective_indicator_transition")
    }

    return new ObjectiveIndicatorEntity({ version: command })
  }
}

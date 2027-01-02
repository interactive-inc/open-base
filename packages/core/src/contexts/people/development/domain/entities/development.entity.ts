import { ConflictError } from "@open-base/core/lib/errors"
import type { DevelopmentChangeValue } from "@open-base/core/people/development/domain/values/development-change.value"

type Props = Readonly<{
  version: DevelopmentChangeValue
  employeeId: string
  enrolledOn?: string | null
  status: "recorded" | "enrolled" | "completed" | "withdrawn"
}>

/** 本人の技能、資格、研修の記録の版。受講中の研修は修了の証拠が付いて完了になる。 */
export class DevelopmentEntity {
  readonly version
  readonly enrolledOn
  readonly employeeId
  readonly status

  constructor(props: Props) {
    this.version = props.version
    this.employeeId = props.employeeId
    this.enrolledOn = props.status === "enrolled" ? props.version.on : (props.enrolledOn ?? null)
    this.status = props.status
    Object.freeze(this)
  }

  /** 最初の版。研修は受講の申し込みから、技能と資格は取得の記録から始める。 */
  static open(command: DevelopmentChangeValue, employeeId: string, today: string) {
    const isTraining = command.kind === "training"

    if (command.expected_revision !== 0 || command.action !== (isTraining ? "enroll" : "record")) {
      return new ConflictError("invalid_development_transition")
    }

    return new DevelopmentEntity({
      version: command,
      employeeId,
      status: isTraining ? "enrolled" : "recorded",
    }).checked(today)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: DevelopmentChangeValue, employeeId: string, today: string) {
    if (
      this.employeeId !== employeeId ||
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      command.kind !== this.version.kind ||
      this.status === "withdrawn" ||
      !["amend", "complete", "withdraw"].includes(command.action)
    ) {
      return new ConflictError("invalid_development_transition")
    }

    if (
      command.action === "complete" &&
      (this.status !== "enrolled" ||
        command.name !== this.version.name ||
        command.on < this.version.on)
    ) {
      return new ConflictError("invalid_development_transition")
    }

    if (
      this.status === "completed" &&
      command.action === "amend" &&
      (!this.enrolledOn || command.on < this.enrolledOn)
    ) {
      return new ConflictError("invalid_development_transition")
    }

    if (command.action === "withdraw" && !command.hasSameContent(this.version)) {
      return new ConflictError("invalid_development_transition")
    }

    const status =
      command.action === "withdraw"
        ? "withdrawn"
        : command.action === "complete"
          ? "completed"
          : this.status

    return new DevelopmentEntity({
      version: command,
      employeeId,
      status,
      enrolledOn: this.enrolledOn,
    }).checked(today)
  }

  /** 修了には証拠が要り、済んだ記録の日付は未来にできない。 */
  private checked(today: string) {
    const isDone = this.status === "completed" || this.status === "recorded"

    if (
      (this.status === "completed" && !this.version.evidence) ||
      (isDone && this.version.on > today)
    ) {
      return new ConflictError("invalid_development_transition")
    }

    return this
  }
}

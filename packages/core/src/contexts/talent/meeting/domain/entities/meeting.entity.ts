import { ConflictError } from "@open-base/core/lib/errors"
import type { MeetingChangeValue } from "@open-base/core/talent/meeting/domain/values/meeting-change.value"

type Props = Readonly<{ version: MeetingChangeValue; employeeId: string }>

/** 面談の版。予定は始まる前に、記録は終わった後に残す。 */
export class MeetingEntity {
  readonly version
  readonly employeeId

  constructor(props: Props) {
    this.version = props.version
    this.employeeId = props.employeeId
    Object.freeze(this)
  }

  /** 最初の版。予定からでも、済んだ面談の記録からでも始められる。 */
  static open(command: MeetingChangeValue, employeeId: string, now: Date) {
    if (
      command.expected_revision !== 0 ||
      (command.action !== "schedule" && command.action !== "record")
    ) {
      return new ConflictError("invalid_meeting_transition")
    }

    return new MeetingEntity({ version: command, employeeId }).checked(now)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.status
  }

  /** 次の版。相手は変えない。 */
  change(command: MeetingChangeValue, employeeId: string, now: Date) {
    if (
      this.employeeId !== employeeId ||
      command.id !== this.id ||
      command.expected_revision !== this.revision ||
      command.partner_id !== this.version.partner_id ||
      this.status === "cancelled" ||
      command.action === "schedule"
    ) {
      return new ConflictError("invalid_meeting_transition")
    }

    if (this.status === "recorded" && command.action !== "amend" && command.action !== "cancel") {
      return new ConflictError("invalid_meeting_transition")
    }

    if (this.status === "scheduled" && command.action === "amend") {
      return new ConflictError("invalid_meeting_transition")
    }

    if (
      command.action === "cancel" &&
      (command.name !== this.version.name ||
        command.starts_at !== this.version.starts_at ||
        command.ends_at !== this.version.ends_at)
    ) {
      return new ConflictError("invalid_meeting_transition")
    }

    return new MeetingEntity({ version: command, employeeId }).checked(now)
  }

  /** 自分との面談、過ぎた予定、終わっていない面談の記録を断る。 */
  private checked(now: Date) {
    const at = now.toISOString()

    if (
      this.employeeId === this.version.partner_id ||
      (this.status === "scheduled" && this.version.starts_at <= at) ||
      (this.status === "recorded" && this.version.ends_at > at)
    ) {
      return new ConflictError("invalid_meeting_transition")
    }

    return this
  }
}

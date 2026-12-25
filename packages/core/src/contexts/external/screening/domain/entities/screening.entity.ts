import { ConflictError } from "@open-base/core/lib/errors"
import type { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"

type Props = Readonly<{ version: ScreeningChangeValue }>

/**
 * 取引前の確認の一件。相手は最初の版から変えない。結果を付けた後は依頼に戻さず、誤った結果は次の版で直すか、取り消す。
 * 取り消した記録には版を足さない。確認した日は記録する日より後にしない。先の日の懸念は、その日まで数えられず、前の結果で
 * 確認が済んだことになるため。
 */
export class ScreeningEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。依頼か、頼まれずに行った確認の結果。 */
  static open(command: ScreeningChangeValue, today: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("screening_revision_conflict")
    }

    if (command.status === "cancelled") {
      return new ConflictError("invalid_screening_transition")
    }

    if (command.isCheckedAfter(today)) {
      return new ConflictError("screening_checked_in_future")
    }

    return new ScreeningEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: ScreeningChangeValue, today: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("screening_revision_conflict")
    }

    if (
      command.subject.type !== this.version.subject.type ||
      command.subject.id !== this.version.subject.id
    ) {
      return new ConflictError("screening_subject_fixed")
    }

    if (
      this.version.status === "cancelled" ||
      (this.version.status === "completed" && command.status === "requested")
    ) {
      return new ConflictError("invalid_screening_transition")
    }

    if (command.isCheckedAfter(today)) {
      return new ConflictError("screening_checked_in_future")
    }

    return new ScreeningEntity({ version: command })
  }
}

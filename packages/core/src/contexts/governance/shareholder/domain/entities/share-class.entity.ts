import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ShareClassValue } from "@open-base/core/governance/shareholder/domain/values/share-class.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ShareClassValue
}>

/** 記録済みの異動の最後の有効日。異動が無ければ null。 */
type ShareClassContext = Readonly<{ latestMovementOn: string | null }>

/**
 * 株式の種類の版。有効日は前の版より前にせず、記録済みの異動の最後の有効日より前にもしない。発行済みの総数を後から
 * 遡って変えると、確かめた異動の合計と合わなくなるため。
 */
export class ShareClassEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(
    command: ShareClassValue,
    context: ShareClassContext,
  ): ShareClassEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("shareholder_class_revision_conflict")
    }

    return ShareClassEntity.effective(command, context)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  change(
    command: ShareClassValue,
    context: ShareClassContext,
  ): ShareClassEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("shareholder_class_revision_conflict")
    }

    if (command.effective_on < this.version.effective_on) {
      return new ConflictError("shareholder_class_effective_backward")
    }

    return ShareClassEntity.effective(command, context)
  }

  /** 最初の版も後の版も、記録済みの異動より前から有効にはしない。 */
  private static effective(
    command: ShareClassValue,
    context: ShareClassContext,
  ): ShareClassEntity | ApplicationError {
    if (context.latestMovementOn !== null && command.effective_on < context.latestMovementOn) {
      return new ConflictError("shareholder_class_before_movement")
    }

    return new ShareClassEntity({ version: command })
  }
}

import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  ShareClassValue,
  type ShareClassCommand,
} from "@open-base/core/governance/shareholder/domain/values/share-class.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  name: string
  issuedShares: number
  effectiveOn: string
  reason: string
}>

/**
 * 株式の種類の版。有効日は前の版より前にせず、記録済みの異動の最後の有効日より前にもしない。発行済みの総数を後から
 * 遡って変えると、確かめた異動の合計と合わなくなるため。
 */
export class ShareClassEntity {
  readonly id
  readonly baseRevision
  readonly name
  readonly issuedShares
  readonly effectiveOn
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.name = props.name
    this.issuedShares = props.issuedShares
    this.effectiveOn = props.effectiveOn
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: ShareClassCommand | null,
    input: ShareClassCommand,
    context: Readonly<{ latestMovementOn: string | null }>,
  ): ShareClassEntity | ApplicationError {
    const next = new ShareClassValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("shareholder_class_revision_conflict")
    }

    if (previous && next.effective_on < previous.effective_on) {
      return new ConflictError("shareholder_class_effective_backward")
    }

    if (context.latestMovementOn !== null && next.effective_on < context.latestMovementOn) {
      return new ConflictError("shareholder_class_before_movement")
    }

    return new ShareClassEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      name: next.name,
      issuedShares: next.issued_shares,
      effectiveOn: next.effective_on,
      reason: next.reason,
    })
  }
}

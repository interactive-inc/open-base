import {
  shareClassCommandSchema,
  type ShareClassCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"

export type ShareClassFailure =
  | "shareholder_class_revision_conflict"
  | "shareholder_class_effective_backward"
  | "shareholder_class_before_movement"

/**
 * 株式の種類の版。有効日は前の版より前にせず、記録済みの異動の最後の有効日より前にもしない。発行済みの総数を後から
 * 遡って変えると、確かめた異動の合計と合わなくなるため。
 */
export class ShareClassEntity {
  private constructor(readonly snapshot: Readonly<ShareClassCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: ShareClassCommand | null,
    input: ShareClassCommand,
    context: Readonly<{ latestMovementOn: string | null }>,
  ): ShareClassEntity | ShareClassFailure {
    const next = Object.freeze(shareClassCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "shareholder_class_revision_conflict"
    if (previous && next.effective_on < previous.effective_on)
      return "shareholder_class_effective_backward"
    if (context.latestMovementOn !== null && next.effective_on < context.latestMovementOn)
      return "shareholder_class_before_movement"
    return new ShareClassEntity(next)
  }
}

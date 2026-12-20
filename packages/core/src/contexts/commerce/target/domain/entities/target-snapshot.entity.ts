import { z } from "zod"
import {
  targetSnapshotCommandSchema,
  type TargetSnapshotCommand,
} from "@open-base/core/commerce/target/domain/target-command"
import {
  targetOutlookSchema,
  type TargetOutlook,
} from "@open-base/core/commerce/target/domain/target-outlook"
import type { TargetRecord } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { canManageTarget } from "@open-base/core/commerce/target/domain/policies/target-visibility.policy"

/** 見込みの写し。一度だけ記録し、版を足さない。写した見通しは、写した時点の目標、確度、商談、受注の版を指す。 */
export const targetSnapshotRecordSchema = targetSnapshotCommandSchema.extend({
  expected_revision: z.literal(0),
  /** 写しを取った人の従業員。 */
  taken_by: z.uuid(),
  outlook: targetOutlookSchema,
})
export type TargetSnapshotRecord = z.infer<typeof targetSnapshotRecordSchema>

export type TargetSnapshotFailure =
  | "target_revision_conflict"
  | "target_cancelled"
  | "target_manager_required"

/** 見込みの写し。写せるのは、有効な目標を管理できる人が、目標の最新の版を指定したときだけ。 */
export class TargetSnapshotEntity {
  private constructor(readonly record: Readonly<TargetSnapshotRecord>) {
    Object.freeze(this)
  }

  static take(
    input: TargetSnapshotCommand,
    context: Readonly<{
      employeeId: string
      target: Readonly<{ revision: number; record: TargetRecord }>
      outlook: TargetOutlook
    }>,
  ): TargetSnapshotEntity | TargetSnapshotFailure {
    const command = targetSnapshotCommandSchema.parse(input)
    const { target, outlook } = context
    if (target.record.status !== "active") return "target_cancelled"
    if (!canManageTarget(target.record, context.employeeId)) return "target_manager_required"
    if (
      command.target_id !== target.record.id ||
      command.target_revision !== target.revision ||
      outlook.target.id !== target.record.id ||
      outlook.target.revision !== target.revision
    )
      return "target_revision_conflict"
    return new TargetSnapshotEntity(
      Object.freeze(
        targetSnapshotRecordSchema.parse({
          ...command,
          expected_revision: 0,
          taken_by: context.employeeId,
          outlook,
        }),
      ),
    )
  }
}

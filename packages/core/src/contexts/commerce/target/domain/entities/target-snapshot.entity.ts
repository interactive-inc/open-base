import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import {
  type TargetSnapshotCommand,
  TargetChangeValue,
} from "@open-base/core/commerce/target/domain/values/target-change.value"
import {
  type TargetOutlook,
  targetOutlookRules,
} from "@open-base/core/commerce/target/lib/target-outlook-rules"
import type { TargetRecord } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetVisibilityService } from "@open-base/core/commerce/target/domain/services/target-visibility.service"

/** 見込みの写し。一度だけ記録し、版を足さない。写した見通しは、写した時点の目標、確度、商談、受注の版を指す。 */
export const targetSnapshotRecordSchema = TargetChangeValue.snapshotCommandSchema.extend({
  expected_revision: z.literal(0),
  /** 写しを取った人の従業員。 */
  taken_by: z.uuid(),
  outlook: targetOutlookRules.schema,
})
export type TargetSnapshotRecord = z.infer<typeof targetSnapshotRecordSchema>

type Props = Readonly<{
  id: string
  targetId: string
  targetRevision: number
  expectedRevision: 0
  takenBy: string
  outlook: TargetOutlook
  reason: string | undefined
}>

/** 見込みの写し。写せるのは、有効な目標を管理できる人が、目標の最新の版を指定したときだけ。 */
export class TargetSnapshotEntity {
  readonly id
  readonly targetId
  readonly targetRevision
  readonly expectedRevision
  readonly takenBy
  readonly outlook
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.targetId = props.targetId
    this.targetRevision = props.targetRevision
    this.expectedRevision = props.expectedRevision
    this.takenBy = props.takenBy
    this.outlook = props.outlook
    this.reason = props.reason
    Object.freeze(this)
  }

  static take(
    input: TargetSnapshotCommand,
    context: Readonly<{
      employeeId: string
      target: Readonly<{ revision: number; record: TargetRecord }>
      outlook: TargetOutlook
    }>,
  ): TargetSnapshotEntity | ConflictError {
    const command = TargetChangeValue.snapshotCommandSchema.parse(input)
    const target = context.target
    const outlook = context.outlook

    if (target.record.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (!new TargetVisibilityService().canManageTarget(target.record, context.employeeId)) {
      return new ConflictError("target_manager_required")
    }

    if (
      command.target_id !== target.record.id ||
      command.target_revision !== target.revision ||
      outlook.target.id !== target.record.id ||
      outlook.target.revision !== target.revision
    ) {
      return new ConflictError("target_revision_conflict")
    }

    const fields: Readonly<TargetSnapshotRecord> = Object.freeze(
      targetSnapshotRecordSchema.parse({
        ...command,
        expected_revision: 0,
        taken_by: context.employeeId,
        outlook,
      }),
    )

    return new TargetSnapshotEntity({
      id: fields.id,
      targetId: fields.target_id,
      targetRevision: fields.target_revision,
      expectedRevision: fields.expected_revision,
      takenBy: fields.taken_by,
      outlook: fields.outlook,
      reason: fields.reason,
    })
  }
}

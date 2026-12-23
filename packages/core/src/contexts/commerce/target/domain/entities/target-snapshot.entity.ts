import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"
import {
  type TargetOutlook,
  targetOutlookRules,
} from "@open-base/core/commerce/target/lib/target-outlook-rules"
import { TargetVisibilityService } from "@open-base/core/commerce/target/domain/services/target-visibility.service"

/** 写しを取った人の従業員。 */
const takenBySchema = z.uuid()

/** 写す目標の最新の版のうち、写せるかの判断に使う項目。 */
type SnapshotTarget = Readonly<{
  id: string
  created_by: string
  owner_id: string
  status: "active" | "cancelled"
}>

type Props = Readonly<{
  id: string
  targetId: string
  targetRevision: number
  expectedRevision: 0
  takenBy: string
  outlook: TargetOutlook
  reason: string | undefined
}>

/**
 * 見込みの写し。一度だけ記録し、版を足さない。写した見通しは、写した時点の目標、確度、商談、受注の版を指す。
 * 写せるのは、有効な目標を管理できる人が、目標の最新の版を指定したときだけ。
 */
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
    request: TargetSnapshotRequestValue,
    context: Readonly<{
      employeeId: string
      target: Readonly<{ revision: number; record: SnapshotTarget }>
      outlook: TargetOutlook
    }>,
  ): TargetSnapshotEntity | ConflictError {
    if (context.target.record.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (!new TargetVisibilityService().canManageTarget(context.target.record, context.employeeId)) {
      return new ConflictError("target_manager_required")
    }

    if (
      request.target_id !== context.target.record.id ||
      request.target_revision !== context.target.revision ||
      context.outlook.target.id !== context.target.record.id ||
      context.outlook.target.revision !== context.target.revision
    ) {
      return new ConflictError("target_revision_conflict")
    }

    return new TargetSnapshotEntity({
      id: request.id,
      targetId: request.target_id,
      targetRevision: request.target_revision,
      expectedRevision: 0,
      takenBy: takenBySchema.parse(context.employeeId),
      outlook: targetOutlookRules.schema.parse(context.outlook),
      reason: request.reason,
    })
  }
}

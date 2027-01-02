import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import type { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"
import type { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"

/** 写しを取った人の従業員。 */
const takenBySchema = z.string().regex(/^\S{1,128}$/)

type Props = Readonly<{
  request: TargetSnapshotRequestValue
  takenBy: string
  outlook: TargetOutlookValue
}>

/**
 * 見込みの写し。一度だけ記録し、版を足さない。写した見通しは、写した時点の目標と商談の版を指し、段階の確度を持つ。
 * 写せるのは、有効な目標を管理できる人が、目標の最新の版を指定したときだけ。
 */
export class TargetSnapshotEntity {
  readonly request
  readonly takenBy
  readonly outlook

  constructor(props: Props) {
    this.request = props.request
    this.takenBy = takenBySchema.parse(props.takenBy)
    this.outlook = props.outlook
    Object.freeze(this)
  }

  static take(
    request: TargetSnapshotRequestValue,
    context: Readonly<{ employeeId: string; target: TargetEntity; outlook: TargetOutlookValue }>,
  ) {
    if (context.target.status !== "active") {
      return new ConflictError("target_cancelled")
    }

    if (!context.target.isManagedBy(context.employeeId)) {
      return new ConflictError("target_manager_required")
    }

    if (
      request.target_id !== context.target.id ||
      request.target_revision !== context.target.revision ||
      context.outlook.target.id !== context.target.id ||
      context.outlook.target.revision !== context.target.revision
    ) {
      return new ConflictError("target_revision_conflict")
    }

    return new TargetSnapshotEntity({
      request,
      takenBy: context.employeeId,
      outlook: context.outlook,
    })
  }

  get id() {
    return this.request.id
  }

  /** 一度だけ記録するので、いつも最初の版になる。 */
  get revision() {
    return 1
  }
}

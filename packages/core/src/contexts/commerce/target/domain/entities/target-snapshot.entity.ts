import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import type { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"
import type { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"

/** 写しを取った人の従業員。 */
const takenBySchema = z.uuid()

type Props = Readonly<{
  request: TargetSnapshotRequestValue
  takenBy: string
  outlook: TargetOutlookValue
}>

/**
 * 見込みの写し。一度だけ記録し、版を足さない。写した見通しは、写した時点の目標、確度、商談、受注の版を指す。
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

  /** 写しの時点の見通しと、今の実績を比べる。写しの内容は読み直さず、写しに残した値だけを使う。 */
  compareWith(current: Pick<TargetOutlookValue, "actual">) {
    return {
      snapshot_id: this.id,
      /** 写しを取った時刻。 */
      as_of: this.outlook.as_of,
      target_revision: this.outlook.target.revision,
      probability_revision: this.outlook.probability.revision,
      /** 写しの時点の見込み、実績、その合計。 */
      forecast_yen: this.outlook.forecast.total_yen,
      actual_yen_then: this.outlook.actual.total_yen,
      projected_yen: this.outlook.projected_yen,
      /** 今の実績。 */
      actual_yen_now: current.actual.total_yen,
      /** 今の実績から写しの時点の見通しを引いた額。負なら見通しに届いていない。 */
      difference_yen: current.actual.total_yen - this.outlook.projected_yen,
    }
  }
}

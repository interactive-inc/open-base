import type { TargetOutlook } from "@open-base/core/commerce/target/lib/target-outlook-rules"

type TargetSnapshotComparison = Readonly<{
  snapshot_id: string
  /** 写しを取った時刻。 */
  as_of: string
  target_revision: number
  probability_revision: number
  /** 写しの時点の見込み、実績、その合計。 */
  forecast_yen: number
  actual_yen_then: number
  projected_yen: number
  /** 今の実績。 */
  actual_yen_now: number
  /** 今の実績から写しの時点の見通しを引いた額。負なら見通しに届いていない。 */
  difference_yen: number
}>

export class CompareTargetSnapshotService {
  /** 写しの時点の見通しと、今の実績を比べる。写しの内容は読み直さず、写しに残した値だけを使う。 */
  compareTargetSnapshot(
    snapshot: Readonly<{ id: string; outlook: TargetOutlook }>,
    current: Pick<TargetOutlook, "actual">,
  ): TargetSnapshotComparison {
    return {
      snapshot_id: snapshot.id,
      as_of: snapshot.outlook.as_of,
      target_revision: snapshot.outlook.target.revision,
      probability_revision: snapshot.outlook.probability.revision,
      forecast_yen: snapshot.outlook.forecast.total_yen,
      actual_yen_then: snapshot.outlook.actual.total_yen,
      projected_yen: snapshot.outlook.projected_yen,
      actual_yen_now: current.actual.total_yen,
      difference_yen: current.actual.total_yen - snapshot.outlook.projected_yen,
    }
  }
}

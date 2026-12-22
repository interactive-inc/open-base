import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { targetSnapshotRevisions as snapshots } from "@open-base/core/database/schema/commerce/target/targets"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  opportunityId: string
}>

/**
 * 商談を消すときに、削除と同じバッチで見込みの写しの参照を検査する。写しが見込みか実績に数えた商談でなければ通し、一つ
 * でも数えていれば全体を取り消す。写しを先に消すか、目標ごと消せば通る。
 */
export class RequireOpportunityUnreferencedByTargetSnapshots {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${snapshots}, json_each(${snapshots.snapshotJson}, '$.outlook.forecast.lines') line
      WHERE json_extract(line.value, '$.opportunity_id') = ${props.opportunityId})
    AND NOT EXISTS (SELECT 1 FROM ${snapshots}, json_each(${snapshots.snapshotJson}, '$.outlook.actual.orders') line
      WHERE json_extract(line.value, '$.opportunity_id') = ${props.opportunityId})`,
    )
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  planPhaseRevisions,
  planReportRevisions,
} from "@open-base/core/database/schema/work/plan/plans"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  projectId: string
}>

/**
 * 案件を消すときに、削除と同じバッチで工程と作業報告の参照を検査する。工程と作業報告のどの版も案件を指していなければ
 * 通し、一つでも指していれば全体を取り消す。工程と作業報告は案件を変えないので、残る記録はどれも案件を指したままになる。
 */
export class RequireProjectUnreferenced {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${planPhaseRevisions}
      WHERE json_extract(${planPhaseRevisions.snapshotJson}, '$.project_id') = ${props.projectId})
    AND NOT EXISTS (SELECT 1 FROM ${planReportRevisions}
      WHERE json_extract(${planReportRevisions.snapshotJson}, '$.project_id') = ${props.projectId})`,
    )
  }
}

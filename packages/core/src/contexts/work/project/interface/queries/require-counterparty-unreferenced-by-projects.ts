import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRevisions } from "@open-base/core/database/schema/work/project/projects"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  counterpartyId: string
}>

/**
 * 取引先を消すときに、削除と同じバッチで案件の参照を検査する。案件のどの版も取引先を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export class RequireCounterpartyUnreferencedByProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${projectRevisions}
      WHERE json_extract(${projectRevisions.snapshotJson}, '$.customer_id') = ${props.counterpartyId})`,
    )
  }
}

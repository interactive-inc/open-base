import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRevisions } from "@open-base/core/database/schema/work/project/projects"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  offeringId: string
}>

/**
 * 商品・サービスを消すときに、削除と同じバッチで案件の参照を検査する。案件のどの版も商品を指していなければ通し、一つでも
 * 指していれば全体を取り消す。案件は追記だけの記録なので、古い版の参照も残る参照として扱う。
 */
export class RequireOfferingUnreferencedByProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${projectRevisions}
      WHERE json_extract(${projectRevisions.snapshotJson}, '$.offering_id') = ${props.offeringId})`,
    )
  }
}

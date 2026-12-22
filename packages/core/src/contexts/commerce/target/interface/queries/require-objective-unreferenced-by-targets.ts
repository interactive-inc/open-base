import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { targetRevisions } from "@open-base/core/database/schema/commerce/target/targets"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  objectiveId: string
}>

/**
 * 目標を消すときに、削除と同じバッチで営業目標の参照を検査する。営業目標のどの版も目標を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export class RequireObjectiveUnreferencedByTargets {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${targetRevisions}
      WHERE json_extract(${targetRevisions.snapshotJson}, '$.objective.id') = ${props.objectiveId})`,
    )
  }
}

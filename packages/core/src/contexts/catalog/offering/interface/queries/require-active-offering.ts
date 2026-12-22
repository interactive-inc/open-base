import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering/offerings"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
  date: string
}>

/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export class RequireActiveOffering {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND coalesce(json_extract(snapshot_json,'$.available_from'),${props.date}) <= ${props.date}
    AND coalesce(json_extract(snapshot_json,'$.available_through'),${props.date}) >= ${props.date} FROM ${offerings}
      WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

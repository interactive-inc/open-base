import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering/offerings"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export function requireActiveOffering(db: D1Database, id: string, date: string) {
  return batchGuard(
    db,
    sql`(
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND coalesce(json_extract(snapshot_json,'$.available_from'),${date}) <= ${date}
    AND coalesce(json_extract(snapshot_json,'$.available_through'),${date}) >= ${date} FROM ${offerings}
      WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
  )
}

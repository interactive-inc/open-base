import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/party/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/** 保存と同じバッチで最新の版を検査する。対象なし・利用停止なら全体を取り消す。 */
export function requireActiveCustomer(db: D1Database, id: string, date: string) {
  return batchGuard(
    db,
    sql`(
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND (
      json_type(snapshot_json, '$.relationships') IS NULL OR EXISTS (
        SELECT 1 FROM json_each(snapshot_json, '$.relationships') link
        WHERE json_extract(link.value,'$.role') = 'customer'
          AND coalesce(json_extract(link.value,'$.starts_on'),${date}) <= ${date}
          AND coalesce(json_extract(link.value,'$.ends_on'),${date}) >= ${date}
      )
    ) FROM ${counterparties}
      WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
  )
}

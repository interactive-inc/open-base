import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering/offerings"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/** 各明細の品名と版を検証する。価格は見積ごとの提示条件なので標準価格で上書きしない。 */
export function requireCurrentOfferings(
  db: D1Database,
  items: readonly { offering_id: string; offering_revision: number; offering_name: string }[],
  date: string,
) {
  const references = items.map(({ offering_id, offering_revision, offering_name }) => ({
    id: offering_id,
    revision: offering_revision,
    name: offering_name,
  }))
  return batchGuard(
    db,
    sql`NOT EXISTS (
   SELECT 1 FROM json_each(${JSON.stringify(references)}) item
   WHERE (SELECT revision=json_extract(item.value,'$.revision')
     AND json_extract(snapshot_json,'$.name')=json_extract(item.value,'$.name')
     AND json_extract(snapshot_json,'$.status')='active'
     AND coalesce(json_extract(snapshot_json,'$.available_from'),${date})<=${date}
     AND coalesce(json_extract(snapshot_json,'$.available_through'),${date})>=${date}
     FROM ${offerings} WHERE record_id=json_extract(item.value,'$.id')
     ORDER BY revision DESC LIMIT 1) IS NOT 1
 )`,
  )
}

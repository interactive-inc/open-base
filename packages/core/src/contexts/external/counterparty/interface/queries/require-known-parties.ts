import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/** 退職済みの所属も記録できるよう、利用停止済みの取引先も含めて存在を検査する。 */
export function requireKnownParties(db: D1Database, ids: readonly string[]) {
  return batchGuard(
    db,
    sql`NOT EXISTS (
   SELECT 1 FROM json_each(${JSON.stringify(ids)}) party WHERE NOT EXISTS (
     SELECT 1 FROM ${counterparties} WHERE record_id = party.value
   )
 )`,
  )
}

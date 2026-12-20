import { sql } from "drizzle-orm"
import { licenseRevisions } from "@open-base/core/database/schema/asset/license/licenses"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 取引先を消すときに、削除と同じバッチでライセンスの参照を検査する。ライセンスのどの版も取引先を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export function requireCounterpartyUnreferenced(db: D1Database, counterpartyId: string) {
  return batchGuard(
    db,
    sql`NOT EXISTS (SELECT 1 FROM ${licenseRevisions}
      WHERE json_extract(${licenseRevisions.snapshotJson}, '$.contract.counterparty_id') = ${counterpartyId})`,
  )
}

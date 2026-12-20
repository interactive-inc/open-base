import { sql } from "drizzle-orm"
import { journalEntryRevisions } from "@open-base/core/database/schema/accounting/journal/journals"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 取引先を消すときに、削除と同じバッチで仕訳の参照を検査する。仕訳のどの版も取引先を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export function requireCounterpartyUnreferenced(db: D1Database, counterpartyId: string) {
  return batchGuard(
    db,
    sql`NOT EXISTS (SELECT 1 FROM ${journalEntryRevisions}
      WHERE json_extract(${journalEntryRevisions.snapshotJson}, '$.counterparty.id') = ${counterpartyId})`,
  )
}

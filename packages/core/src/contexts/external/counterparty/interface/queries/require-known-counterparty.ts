import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 他の業務が取引先を指すときに、保存と同じバッチで取引先が記録されていることを確かめる。利用を止めた取引先も過去の
 * 記録を残すために指せる。役割と期間は読まない。
 */
export function requireKnownCounterparty(db: D1Database, id: string) {
  return batchGuard(
    db,
    sql`EXISTS ${new QueryBuilder()
      .select({ one: sql`1` })
      .from(counterparties)
      .where(eq(counterparties.recordId, id))}`,
  )
}

import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import type { SystemDatabase } from "@open-base/core/lib/database/system-database"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  database: SystemDatabase
  condition: SQL
  /** 止まったときに `isAbortedByGuard(error, reason)` で見分ける名前。 */
  reason: string
}>

/** 条件を満たさなければ、`reason` を理由にバッチを止める文。書き込みと同じバッチの、守りたい文の前か後に並べる。 */
export function abortUnless(props: Props): BatchStatement {
  return props.database
    .select({
      ok: sql`CASE WHEN ${props.condition} THEN 1 ELSE json_extract('{}', ${props.reason}) END`,
    })
    .from(sql`(SELECT 1)`)
}

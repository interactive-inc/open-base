import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 条件が真でなければ、同じバッチ全体を取り消す文を作る。
 * D1 は JSON の解析に失敗した文でバッチを中断するので、偽のときは空の JSON を読む。
 */
export function batchGuard(db: D1Connection, condition: SQL): D1PreparedStatement {
  return toD1Statement(
    db,
    sql`SELECT CASE WHEN ${condition} THEN 1 ELSE json_extract('', '$') END AS ok`,
  )
}

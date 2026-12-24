import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 条件がいま真かを読む。 */
export async function checkCondition(db: D1Connection, condition: SQL): Promise<boolean> {
  const value = await toD1Statement(
    db,
    sql`SELECT CASE WHEN ${condition} THEN 1 ELSE 0 END AS matched`,
  ).first<number>("matched")

  return value === 1
}

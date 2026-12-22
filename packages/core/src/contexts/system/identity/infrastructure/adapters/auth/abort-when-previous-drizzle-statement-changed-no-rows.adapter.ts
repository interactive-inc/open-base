import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

/** 直前のDrizzle mutationが0行ならD1 batchをrollbackさせるguard query。 */
export class AbortWhenPreviousDrizzleStatementChangedNoRowsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  abortWhenPreviousDrizzleStatementChangedNoRows() {
    return this.c.var.database
      .select({
        ok: sql<number>`CASE WHEN changes() = 0 THEN json_extract('', '$') ELSE 1 END`,
      })
      .from(sql`(SELECT 1)`)
  }
}

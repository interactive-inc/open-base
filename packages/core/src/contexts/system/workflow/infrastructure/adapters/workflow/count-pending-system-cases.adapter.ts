import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** 未完了System Caseの件数だけを公開し、保存形式を下位contextへ漏らさない。 */
export class CountPendingSystemCasesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async countPendingSystemCases(): Promise<number | Error> {
    try {
      return (
        (await toD1Statement(
          this.c.env.DB,
          sql`SELECT count(*) AS total FROM system_cases WHERE status = 'pending'`,
        ).first<number>("total")) ?? 0
      )
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to count pending System Cases")
    }
  }
}

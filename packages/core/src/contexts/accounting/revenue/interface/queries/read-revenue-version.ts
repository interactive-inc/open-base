import { count } from "drizzle-orm"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { revenueScheduleRevisions } from "@open-base/core/database/schema/accounting/revenue"

/** 計上の版は追加だけが可能。照合の途中で版が増えたら、異なる時点の合計を比べない。 */
export class ReadRevenueVersion {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute() {
    const rows = await this.c.var.database
      .select({ version: count() })
      .from(revenueScheduleRevisions)

    return rows[0]!.version
  }
}

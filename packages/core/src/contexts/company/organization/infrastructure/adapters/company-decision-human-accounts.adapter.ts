import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { ActiveAccountIdsSql } from "@open-base/core/system/identity/interface/queries/active-account-ids-sql"

/** 判定時点に存在する有効な人間のAccountだけを会社の判断候補へ渡す。 */
export class CompanyDecisionHumanAccountsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(
    accountIds: ReadonlyArray<string>,
    resolvedAt: Date,
  ): Promise<ReadonlySet<string> | Error> {
    if (!Number.isFinite(resolvedAt.getTime())) {
      return new Error("Company decision clock is invalid")
    }

    try {
      const active = new ActiveAccountIdsSql().execute({ accountIds, humanAt: resolvedAt })

      const rows = await toD1Statement(this.c.env.DB, sql`SELECT account_id FROM ${active}`).all<{
        account_id: string
      }>()

      return new Set(rows.results.map((row) => row.account_id))
    } catch (cause) {
      return new Error("failed to read active System Accounts", { cause })
    }
  }
}

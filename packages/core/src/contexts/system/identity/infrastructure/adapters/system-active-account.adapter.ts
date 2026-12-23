import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 指定された一意Account ID集合がすべてactiveかを一回のbounded queryで検証する。 */
export class SystemActiveAccountAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async containsAll(accountIds: ReadonlyArray<AccountIdValue["value"]>): Promise<boolean | Error> {
    const uniqueAccountIds = [...new Set(accountIds)]

    if (uniqueAccountIds.length === 0 || uniqueAccountIds.length > 100) {
      return false
    }

    try {
      const total = await toD1Statement(
        this.c.env.DB,
        sql`SELECT count(*) AS total
         FROM system_accounts
         WHERE status = 'active'
           AND id IN (SELECT value FROM json_each(${JSON.stringify(uniqueAccountIds)}))`,
      ).first<number>("total")

      return total === uniqueAccountIds.length
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to verify active System Accounts")
    }
  }
}

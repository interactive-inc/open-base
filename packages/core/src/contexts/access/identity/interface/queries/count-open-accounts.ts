import type { Context } from "@open-base/core/lib/database/execution-context"
import { systemAccounts as accounts } from "@open-base/core/database/schema/access/identity/system-account"
import { and, count, eq, isNull, sql } from "drizzle-orm"

type Props = Readonly<{ accountIds: readonly string[] }>

/** 一時的なロックは停止の代わりにならない。存在しない識別子と停止済みを区別する。 */
export class CountOpenAccounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await this.c.var.database
      .select({
        known: count(),
        open: count(
          sql`case when ${and(isNull(accounts.closedAt), eq(accounts.status, "active"))} then 1 end`,
        ),
        locked: count(
          sql`case when ${and(isNull(accounts.closedAt), eq(accounts.status, "locked"))} then 1 end`,
        ),
      })
      .from(accounts)
      .where(
        sql`${accounts.id} in (select value from json_each(${JSON.stringify(props.accountIds)}))`,
      )

    return rows[0]!
  }
}

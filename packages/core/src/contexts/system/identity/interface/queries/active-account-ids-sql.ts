import { and, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { systemAccounts as accounts } from "@open-base/core/database/schema/system/identity/system-account"

type Props = Readonly<{
  accountIds: readonly string[]
}>

/**
 * 渡したアカウントのうち、今も有効なものの識別子を選ぶ副問い合わせ。ほかの業務の書き込みや読み取りの条件に入れて、
 * 同じ時点の状態を確かめるために使う。
 */
export class ActiveAccountIdsSql {
  execute(props: Props): SQL {
    return sql`${new QueryBuilder()
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.status, "active"),
          sql`${accounts.id} IN (SELECT value FROM json_each(${JSON.stringify(props.accountIds)}))`,
        ),
      )}`
  }
}

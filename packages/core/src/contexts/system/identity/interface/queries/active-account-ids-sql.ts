import { and, eq, lte, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { systemActiveAccounts as accounts } from "@open-base/core/database/schema/system/identity/system-active-account"

type Props = Readonly<{
  accountIds: readonly string[]
  /** 渡すと、この時刻にもういた人だけを選び、機械や連携のアカウントを除く。 */
  humanAt?: Date
}>

/**
 * 渡したアカウントのうち、今も有効なものの識別子を選ぶ副問い合わせ。ほかの業務の書き込みや読み取りの条件に入れて、
 * 同じ時点の状態を確かめるために使う。
 */
export class ActiveAccountIdsSql {
  execute(props: Props): SQL {
    return sql`${new QueryBuilder()
      .select({ id: accounts.accountId })
      .from(accounts)
      .where(
        and(
          sql`${accounts.accountId} IN (SELECT value FROM json_each(${JSON.stringify(props.accountIds)}))`,
          props.humanAt === undefined
            ? undefined
            : and(eq(accounts.kind, "human"), lte(accounts.createdAt, props.humanAt)),
        ),
      )}`
  }
}

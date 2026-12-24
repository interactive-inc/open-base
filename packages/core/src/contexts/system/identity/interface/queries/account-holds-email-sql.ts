import { and, isNull, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { systemAccounts as accounts } from "@open-base/core/database/schema/system/identity/system-account"
import {
  systemIdentityBindings as bindings,
  systemIdentityProfiles as profiles,
} from "@open-base/core/database/schema/system/identity/system-core"

type Props = Readonly<{
  emails: readonly string[]
}>

/**
 * 渡したメールアドレスのどれかを、閉じていないアカウントの取り消していない本人確認が連絡先として持つかの条件。
 * 大小は区別しない。渡すメールアドレスは小文字にそろえておく。アカウントの状態（停止、ロック）は問わない。
 */
export class AccountHoldsEmailSql {
  execute(props: Props): SQL {
    return sql`EXISTS ${new QueryBuilder()
      .select({ one: sql`1` })
      .from(profiles)
      .innerJoin(bindings, sql`${bindings.id} = ${profiles.identityId}`)
      .innerJoin(accounts, sql`${accounts.id} = ${bindings.accountId}`)
      .where(
        and(
          isNull(bindings.revokedAt),
          isNull(accounts.closedAt),
          sql`lower(${profiles.email}) IN (SELECT value FROM json_each(${JSON.stringify(props.emails)}))`,
        ),
      )}`
  }
}

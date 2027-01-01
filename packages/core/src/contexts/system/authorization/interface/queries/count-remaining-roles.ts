import type { Context } from "@open-base/core/lib/database/execution-context"
import { systemAccountRoleBindings as roles } from "@open-base/core/database/schema/system/authorization/system-account-role-binding"
import { and, count, gt, isNull, or, sql } from "drizzle-orm"

type Props = Readonly<{ accountIds: readonly string[]; at: Date }>

/** 本人に残したロールと、グループに在籍するために使えるロールを分ける。 */
export class CountRemainingRoles {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await this.c.var.database
      .select({
        direct: count(sql`case when ${roles.groupId} is null then 1 end`),
        group: count(roles.groupId),
      })
      .from(roles)
      .where(
        and(
          sql`${roles.accountId} in (select value from json_each(${JSON.stringify(props.accountIds)}))`,
          or(isNull(roles.revokedAt), gt(roles.revokedAt, props.at)),
        ),
      )

    return rows[0]!
  }
}

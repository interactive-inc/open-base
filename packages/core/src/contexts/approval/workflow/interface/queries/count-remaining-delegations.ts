import type { Context } from "@open-base/core/lib/database/execution-context"
import { systemDelegations as delegations } from "@open-base/core/database/schema/approval/workflow/system-workflow"
import { and, count, gt, isNull, or, sql } from "drizzle-orm"

type Props = Readonly<{ accountIds: readonly string[]; at: Date }>

/** 本人からの委任と本人への委任は開始前の分も数える。申請の内容や相手の情報は開示しない。 */
export class CountRemainingDelegations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const ids = sql`(select value from json_each(${JSON.stringify(props.accountIds)}))`
    const given = sql`${delegations.delegatorAccountId} in ${ids}`
    const received = sql`${delegations.delegateAccountId} in ${ids}`

    const rows = await this.c.var.database
      .select({
        given: count(sql`case when ${given} then 1 end`),
        received: count(sql`case when ${received} then 1 end`),
      })
      .from(delegations)
      .where(
        and(
          or(given, received),
          gt(delegations.endsAt, props.at),
          or(isNull(delegations.revokedAt), gt(delegations.revokedAt, props.at)),
        ),
      )

    return rows[0]!
  }
}

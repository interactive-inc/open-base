import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{ limit: number; offset: number; id?: string | undefined }>

/** 業務の担当者にできる主体。アカウントの識別子は入口で氏名を引くためだけに使う。 */
export class ListAssignablePrincipals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const query = toD1Statement(
      this.c.env.DB,
      sql`
      SELECT p.id, p.account_id, p.kind,
        CASE WHEN p.kind = 'agent' AND instr(p.name, '@') = 0 THEN p.name END AS agent_name,
        a.status = 'active' AS active
      FROM system_principals p JOIN system_accounts a ON a.id = p.account_id
      WHERE p.kind IN ('human', 'agent') ${props.id ? sql`AND p.id = ${props.id}` : sql``}
      ORDER BY p.id LIMIT ${props.limit} OFFSET ${props.offset}`,
    )

    const batch = await this.c.env.DB.batch<{
      id: string
      account_id: AccountIdValue["value"]
      kind: "human" | "agent"
      agent_name: string | null
      active: number
    }>([query, ...this.c.var.revisions.access.guards])

    return batch[0]!.results
  }
}

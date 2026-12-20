import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

export type SystemPrincipalKind = "human" | "agent" | "service" | "connector"

/**
 * 業務が主体を担当者などとして指すときに、保存と同じバッチで、主体が指定の種類で、アカウントが有効なことを確かめる。
 * 条件に合わなければバッチ全体を中断し、読んだ後に主体のアカウントが止められた保存を取り消す。主体の名前は読まない。
 */
export class SystemActivePrincipalGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(principalId: string, kinds: ReadonlyArray<SystemPrincipalKind>): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
         SELECT 1 FROM system_principals principal
         INNER JOIN system_accounts account ON account.id = principal.account_id
         WHERE principal.id = ${principalId}
           AND principal.kind IN (SELECT value FROM json_each(${JSON.stringify([...kinds])}))
           AND account.status = 'active'
       ) THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
    )
  }
}

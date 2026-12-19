import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SessionEntity } from "@open-base/core/system/identity/domain/entities/session.entity"

type PrepareSystemSessionCreateInvariantAdapterContext = D1Database
type Context = PrepareSystemSessionCreateInvariantAdapterContext

/** SessionEntity発行後のrowがDomain入力と完全一致することをtransaction内で検証する。 */
export class PrepareSystemSessionCreateInvariantAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepareSystemSessionCreateInvariant(session: SessionEntity): D1PreparedStatement {
    return toD1Statement(
      this.c,
      sql`SELECT CASE WHEN EXISTS (
         SELECT 1
         FROM system_sessions
         WHERE id = ${session.id}
           AND account_id = ${session.accountId}
           AND family_id = ${session.familyId}
           AND token_hash = ${session.tokenHash}
           AND token_version = ${session.tokenVersion}
           AND created_at = ${session.createdAt.getTime()}
           AND expires_at = ${session.expiresAt.getTime()}
           AND rotated_at IS ${session.rotatedAt?.getTime() ?? null}
           AND revoked_at IS ${session.revokedAt?.getTime() ?? null}
       ) THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }
}

import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { IdentityId } from "@open-base/core/system/identity/domain/schemas/identity/identity-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** System Identity profile の email 更新statementを作る。 */
export class SystemIdentityProfileUpdateAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(identityId: IdentityId, email: string, updatedAt: Date): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`UPDATE system_identity_profiles
       SET email = ${email}, updated_at = max(updated_at + 1, ${updatedAt.getTime()})
       WHERE identity_id = ${identityId}`,
    )
  }
}

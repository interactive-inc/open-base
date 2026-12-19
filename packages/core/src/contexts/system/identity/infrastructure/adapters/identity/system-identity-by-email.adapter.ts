import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  zAccountId,
  type AccountId,
} from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import {
  zIdentityId,
  type IdentityId,
} from "@open-base/core/system/identity/domain/schemas/identity/identity-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

export type SystemIdentityByEmail = Readonly<{
  accountId: AccountId
  identityId: IdentityId
}>
type Context = SystemD1Context

/** verified email を持つactive System Identityを検索する。 */
export class SystemIdentityByEmailAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(email: string): Promise<SystemIdentityByEmail | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT identity.id AS identity_id, identity.account_id
         FROM system_identity_profiles profile
         INNER JOIN system_identity_bindings identity ON identity.id = profile.identity_id
         WHERE lower(profile.email) = lower(${email})
           AND profile.email_verified = 1
           AND identity.activated_at IS NOT NULL
           AND identity.revoked_at IS NULL
         ORDER BY CASE WHEN identity.provider = 'password' THEN 0 ELSE 1 END,
                  identity.created_at, identity.id
         LIMIT 1`,
      ).first<{ account_id: unknown; identity_id: unknown }>()
      if (row === null) return null
      const accountId = zAccountId.safeParse(row.account_id)
      const identityId = zIdentityId.safeParse(row.identity_id)
      if (!accountId.success || !identityId.success) {
        return new Error("System Identity email index is invalid")
      }

      return Object.freeze({ accountId: accountId.data, identityId: identityId.data })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find System Identity by email")
    }
  }
}

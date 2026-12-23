import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type SystemIdentityByEmail = Readonly<{
  accountId: AccountIdValue["value"]
  identityId: IdentityIdValue["value"]
}>

type Props = Readonly<{
  email: string
}>

/** verified email を持つactive System Identityを検索する。 */
export class ReadSystemIdentityByEmail {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemIdentityByEmail | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT identity.id AS identity_id, identity.account_id
         FROM system_identity_profiles profile
         INNER JOIN system_identity_bindings identity ON identity.id = profile.identity_id
         WHERE lower(profile.email) = lower(${props.email})
           AND profile.email_verified = 1
           AND identity.activated_at IS NOT NULL
           AND identity.revoked_at IS NULL
         ORDER BY CASE WHEN identity.provider = 'password' THEN 0 ELSE 1 END,
                  identity.created_at, identity.id
         LIMIT 1`,
      ).first<{ account_id: string; identity_id: string }>()

      if (row === null) {
        return null
      }

      return Object.freeze({
        accountId: new AccountIdValue({ value: row.account_id }).value,
        identityId: new IdentityIdValue({ value: row.identity_id }).value,
      })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find System Identity by email")
    }
  }
}

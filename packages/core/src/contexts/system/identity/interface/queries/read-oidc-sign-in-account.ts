import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import { z } from "zod"

const zAccountId = z.uuid().brand<"AccountId">()

type OidcSignInAccount = Readonly<{
  accountId: AccountId
  /** Identityに登録されたメールアドレス。無ければ null。 */
  email: string | null
}>

type Props = Readonly<{ subject: string }>

/**
 * OIDCのsubjectに結び付いた、有効なIdentityとAccountを引く。
 * 有効化前、失効済みのIdentityや、停止・閉鎖したAccountなら null。
 */
export class ReadOidcSignInAccount {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<OidcSignInAccount | null | Error> {
    if (props.subject.length === 0 || props.subject.length > 255) {
      return null
    }

    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT identity.account_id, profile.email
         FROM system_identity_bindings identity
         INNER JOIN system_accounts account
           ON account.id = identity.account_id
          AND account.status = 'active' AND account.closed_at IS NULL
         LEFT JOIN system_identity_profiles profile ON profile.identity_id = identity.id
         WHERE identity.provider = 'oidc' AND identity.subject = ${props.subject}
           AND identity.activated_at IS NOT NULL AND identity.revoked_at IS NULL
         LIMIT 1`,
      ).first<{ account_id: string; email: string | null }>()

      if (row === null) {
        return null
      }

      const accountId = zAccountId.safeParse(row.account_id)

      if (!accountId.success) {
        return new Error("OIDC Account id is invalid")
      }

      return Object.freeze({ accountId: accountId.data, email: row.email })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find OIDC sign-in Account")
    }
  }
}

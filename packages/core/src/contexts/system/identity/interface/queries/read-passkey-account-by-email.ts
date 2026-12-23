import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ email: string }>

/** 失効していないパスキーのIdentityのメールアドレスから、有効なAccountを1件だけ引く。 */
export class ReadPasskeyAccountByEmail {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<AccountIdValue["value"] | null | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT DISTINCT identity.account_id
         FROM system_identity_profiles profile
         INNER JOIN system_identity_bindings identity
           ON identity.id = profile.identity_id
          AND identity.provider = 'passkey' AND identity.revoked_at IS NULL
         INNER JOIN system_accounts account
           ON account.id = identity.account_id
          AND account.status = 'active' AND account.closed_at IS NULL
         WHERE profile.email = ${props.email}
         LIMIT 2`,
      ).all<{ account_id: string }>()

      if (!rows.success) {
        return new Error("failed to find passkey Account by email")
      }

      const row = rows.results.at(0)

      // 同じメールアドレスのAccountが複数あれば、どれか一方を選ばずに見つからない扱いにする。
      if (row === undefined || rows.results.length > 1) {
        return null
      }

      return new AccountIdValue({ value: row.account_id }).value
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find passkey Account by email")
    }
  }
}

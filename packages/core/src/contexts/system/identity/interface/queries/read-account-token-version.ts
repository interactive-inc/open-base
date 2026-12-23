import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"

type Props = Readonly<{
  accountId: string
  provider: "password" | "passkey" | "oidc"
}>

/**
 * 指定した方式でサインインできるAccountの現在のtoken版を返す。できなければ null。
 * サインインの基盤がセッションを作るときに記録し、API側で現在の値と照合する。
 */
export class ReadAccountTokenVersion {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<number | null | Error> {
    const accountId = zAccountId.safeParse(props.accountId)

    if (!accountId.success) {
      return null
    }

    try {
      // その方式の有効で失効していないIdentityを持つAccountだけがセッションを作れる。
      return await toD1Statement(
        this.c.env.DB,
        sql`SELECT account.token_version
         FROM system_accounts account
         WHERE account.id = ${accountId.data} AND account.status = 'active' AND account.closed_at IS NULL
           AND EXISTS (
             SELECT 1 FROM system_identity_bindings identity
             WHERE identity.account_id = account.id AND identity.provider = ${props.provider}
               AND identity.activated_at IS NOT NULL AND identity.revoked_at IS NULL
           )`,
      ).first<number>("token_version")
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to read System Account token version")
    }
  }
}

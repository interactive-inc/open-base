import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** 未失効のCLI token交換用codeをDELETE RETURNINGで一度だけ消費し、発行時のtoken versionを返す。 */
export class ConsumeSystemCliLoginCodeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async consumeSystemCliLoginCode(
    codeHash: string,
    now: Date,
  ): Promise<Readonly<{ accountId: AccountId; tokenVersion: number }> | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`DELETE FROM system_cli_login_codes
       WHERE code_hash = ${codeHash} AND expires_at > ${now.getTime()}
       RETURNING account_id, token_version`,
      ).first<{ account_id: string; token_version: number }>()
      if (row === null) return null
      const accountId = zAccountId.safeParse(row.account_id)
      if (!accountId.success) return new Error("invalid System AccountEntity ID")
      if (!Number.isSafeInteger(row.token_version) || row.token_version < 0) {
        return new Error("invalid System CLI login code token version")
      }
      return { accountId: accountId.data, tokenVersion: row.token_version }
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to consume System CLI login code")
    }
  }
}

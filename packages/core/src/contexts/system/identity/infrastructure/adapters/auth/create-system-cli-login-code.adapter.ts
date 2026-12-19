import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** CLI token交換用codeのhashとAccount、発行時のtoken versionを短期間保存する。 */
export class CreateSystemCliLoginCodeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async createSystemCliLoginCode(
    input: Readonly<{
      codeHash: string
      accountId: AccountId
      tokenVersion: number
      createdAt: Date
      expiresAt: Date
    }>,
  ): Promise<null | Error> {
    try {
      await toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_cli_login_codes
         (code_hash, account_id, token_version, created_at, expires_at)
       VALUES (${input.codeHash}, ${input.accountId}, ${input.tokenVersion}, ${input.createdAt.getTime()}, ${input.expiresAt.getTime()})`,
      ).run()
      return null
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to create System CLI login code")
    }
  }
}

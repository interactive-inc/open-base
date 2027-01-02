import { credentialIssuanceCheck } from "@open-base/core/database/schema/access/identity/credential-issuance-check"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"

type SystemCredentialIssuanceAuthorityInput = Readonly<{
  actorAccountId: string
  accountId: string
  now: Date
  allowSelf: boolean
}>

/** 他人になりすませる資格の発行は、現在有効な全体権限で対象の全権限を包含する場合だけ許す。 */
export class AuthorizeCredentialIssuance {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  private query(input: SystemCredentialIssuanceAuthorityInput, abort: boolean) {
    const database = this.c.var.database

    return database
      .select({
        ok: credentialIssuanceCheck(input, sql`system_account_role_bindings`, abort),
      })
      .from(sql`(SELECT 1)`)
  }

  async canIssue(input: SystemCredentialIssuanceAuthorityInput): Promise<boolean> {
    if (!Number.isSafeInteger(input.now.getTime())) {
      return false
    }

    const result = await this.query(input, false).get()

    return result?.ok === 1
  }

  /** 同じ保存単位に含め、権限の失効や対象の昇格があれば全変更を取り消す。 */
  prepare(input: SystemCredentialIssuanceAuthorityInput) {
    return this.query(input, true)
  }
}

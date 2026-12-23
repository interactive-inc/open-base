import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AuthorizeCredentialIssuance } from "@open-base/core/system/identity/interface/queries/authorize-credential-issuance"

export class AuthorizeIdentityAttachment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 対象Accountへの追加を操作主体に許すかを返す。評価できない場合はErrorを返す。 */
  async canAttach(input: {
    accountId: AccountIdValue["value"]
    actorAccountId: AccountIdValue["value"]
    now: Date
  }): Promise<boolean | Error> {
    if (!Number.isSafeInteger(input.now.getTime())) {
      return false
    }

    try {
      return await new AuthorizeCredentialIssuance(this.c).canIssue({
        ...input,
        allowSelf: false,
      })
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to evaluate System Identity attachment authority")
    }
  }
}

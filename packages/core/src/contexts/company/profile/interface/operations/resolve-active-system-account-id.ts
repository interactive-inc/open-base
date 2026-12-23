import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"

type Props = Readonly<{
  accountIdInput: string
}>

/** Company の操作主体が active な canonical System Account かを確認する。 */
export class ResolveActiveSystemAccountId {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<AccountId | Error> {
    const accountId = zAccountId.safeParse(props.accountIdInput)

    if (!accountId.success) {
      return new Error("canonical System Account ID is invalid")
    }

    const account = await new SystemAccountDirectory(this.c).find(accountId.data)

    if (account instanceof Error) {
      return new Error("failed to resolve canonical System Account", { cause: account })
    }

    return account?.status === "active"
      ? accountId.data
      : new Error("canonical System Account is not active")
  }
}

import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"

type Props = Readonly<{ accountId: AccountIdValue["value"] }>

/** Accountが存在し、今も有効かを答える。 */
export class IsAccountActive {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<boolean | Error> {
    const account = await new SystemAccountDirectory(this.c).find(props.accountId)

    if (account instanceof Error) {
      return account
    }

    return account?.status === "active"
  }
}

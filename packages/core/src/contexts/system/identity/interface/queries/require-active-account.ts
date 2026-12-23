import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IsAccountActive } from "@open-base/core/system/identity/interface/queries/is-account-active"

type Props = Readonly<{ accountId: AccountIdValue["value"] }>

/** セッションが指すAccountの存在と現在の有効性を確認し、有効なら同じ識別子を返す。 */
export class RequireActiveAccount {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<AccountIdValue["value"] | Error> {
    const active = await new IsAccountActive(this.c).execute({ accountId: props.accountId })

    if (active instanceof Error) {
      return new Error("failed to resolve canonical System Account", { cause: active })
    }

    return active ? props.accountId : new Error("canonical System Account is not active")
  }
}

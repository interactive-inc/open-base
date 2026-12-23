import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/system-principal.repository"

type Props = Readonly<{
  accountIds: ReadonlyArray<AccountIdValue["value"]>
}>

/** 指定したAccountに対応するPrincipalをまとめて読む。 */
export class ReadSystemPrincipals {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemPrincipalRepository(this.c).findMany({ accountIds: props.accountIds })
  }
}

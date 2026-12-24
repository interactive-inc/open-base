import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { DelegationRepository } from "@open-base/core/system/workflow/infrastructure/repositories/delegation.repository"

type Props = Readonly<{ accountId: AccountIdValue["value"] }>

/** 任せた分と任された分の委任を、取り消した分も含めて読む。 */
export class ListDelegations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    return new DelegationRepository(this.c).listByAccount(props.accountId)
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-principal.repository"

type Props =
  | Readonly<{ principalId: string; accountId?: never }>
  | Readonly<{ principalId?: never; accountId: string }>

/** PrincipalかAccountの識別子から、対応するPrincipalを一つ読む。 */
export class ReadSystemPrincipal {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemPrincipalRepository(this.c).find(props)
  }
}

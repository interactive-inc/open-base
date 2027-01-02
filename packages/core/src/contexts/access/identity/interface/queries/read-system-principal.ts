import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPrincipalRepository } from "@open-base/core/access/identity/infrastructure/repositories/system-principal.repository"

type Props =
  | Readonly<{ principalId: string; accountId?: never }>
  | Readonly<{ principalId?: never; accountId: string }>

/** PrincipalかAccountの識別子から、対応するPrincipalを一つ読む。 */
export class ReadSystemPrincipal {
  constructor(private readonly c: Context) {}

  async nonHumanAccountIds(
    accountIds: ReadonlyArray<string>,
  ): Promise<ReadonlySet<string> | Error> {
    const principals = await new SystemPrincipalRepository(this.c).findMany({ accountIds })

    if (principals instanceof Error) {
      return principals
    }

    return new Set(
      principals
        .filter((principal) => principal.kind !== "human")
        .map((principal) => principal.accountId),
    )
  }

  execute(props: Props) {
    return new SystemPrincipalRepository(this.c).find(props)
  }
}

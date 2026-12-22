import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenPrincipalDirectory } from "@open-base/core/system/identity/interface/operations/open-principal-directory"
import { OpenAccountDirectory } from "@open-base/core/system/identity/interface/operations/open-account-directory"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

/** 判定時点に存在する有効な人間のAccountだけを会社の判断候補へ渡す。 */
export class CompanyDecisionHumanAccountsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findMany(
    accountIds: ReadonlyArray<string>,
    resolvedAt: Date,
  ): Promise<ReadonlySet<string> | Error> {
    if (!Number.isFinite(resolvedAt.getTime())) {
      return new Error("Company decision clock is invalid")
    }

    const parsedAccountIds = zAccountId.array().safeParse(accountIds)

    if (!parsedAccountIds.success) {
      return parsedAccountIds.error
    }

    const accounts = await new OpenAccountDirectory(this.c).findMany(parsedAccountIds.data)

    if (accounts instanceof Error) {
      return accounts
    }

    const active = accounts.filter(
      (account) =>
        account.status === "active" && account.closedAt === null && account.createdAt <= resolvedAt,
    )

    const principals = await new OpenPrincipalDirectory(this.c).findMany({
      accountIds: active.map((account) => account.id),
    })

    if (principals instanceof Error) {
      return principals
    }

    return new Set(
      principals
        .filter((principal) => principal.kind === "human" && principal.createdAt <= resolvedAt)
        .map((principal) => String(principal.accountId)),
    )
  }
}

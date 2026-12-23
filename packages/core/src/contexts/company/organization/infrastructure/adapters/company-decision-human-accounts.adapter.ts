import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadSystemPrincipals } from "@open-base/core/system/identity/interface/queries/read-system-principals"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"
import { z } from "zod"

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

    const parsedAccountIds = z
      .custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value))
      .array()
      .safeParse(accountIds)

    if (!parsedAccountIds.success) {
      return parsedAccountIds.error
    }

    const accounts = await new SystemAccountDirectory(this.c).findMany(parsedAccountIds.data)

    if (accounts instanceof Error) {
      return accounts
    }

    const active = accounts.filter(
      (account) =>
        account.status === "active" && account.closedAt === null && account.createdAt <= resolvedAt,
    )

    const principals = await new ReadSystemPrincipals(this.c).execute({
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

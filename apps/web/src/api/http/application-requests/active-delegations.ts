import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemD1ProcedureDelegationAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/system-d1-procedure-delegation.adapter"
import { RequireActiveAccount } from "@open-base/core/system/identity/interface/queries/require-active-account"
import { InternalError } from "@/lib/errors"

/** 委任の一覧・作成・取消では、セッションのアカウントが現在も有効なことを確認する。 */
export async function activeDelegations(c: Context, actorId: AccountIdValue["value"]) {
  const accountId = await new RequireActiveAccount(c).execute({ accountId: actorId })
  if (accountId instanceof Error) {
    throw new InternalError("failed to resolve canonical actor", { cause: accountId })
  }
  return { accountId, repository: new SystemD1ProcedureDelegationAdapter(c) }
}

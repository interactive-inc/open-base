import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemD1ProcedureDelegationAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-procedure-delegation.adapter"
import { resolveActiveSystemAccountId } from "@/api/http/accounts/resolve-active-system-account-id"
import { InternalError } from "@/lib/http/errors"

/** 委任の一覧・作成・取消では、セッションのアカウントが現在も有効なことを確認する。 */
export async function activeDelegations(c: Context, actorId: AccountId) {
  const accountId = await resolveActiveSystemAccountId(c, actorId)
  if (accountId instanceof Error) {
    throw new InternalError("failed to resolve canonical actor")
  }
  return { accountId, repository: new SystemD1ProcedureDelegationAdapter(c) }
}

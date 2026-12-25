import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IsAccountActive } from "@open-base/core/system/identity/interface/queries/is-account-active"
import { ReadSystemPrincipal } from "@open-base/core/system/identity/interface/queries/read-system-principal"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"

/**
 * 担当者か引き継ぎ先に指定されたアカウントを、作業に関わる一人として読む。担当者にはエージェントも指定できる。居ない人、
 * 止まっている人、サービスは `invalid` で返す。断るかは、再送かどうかを見分けた後にユースケースが決める。
 */
export async function readWorkRecipient(
  c: Context,
  accountId: string,
): Promise<SystemWorkActorValue | SystemWorkItemError> {
  if (!AccountIdValue.isValid(accountId)) {
    return new SystemWorkItemError("invalid")
  }
  const active = await new IsAccountActive(c).execute({ accountId })
  if (active instanceof Error) {
    return new SystemWorkItemError("unavailable", active)
  }
  const principal = await new ReadSystemPrincipal(c).execute({ accountId })
  if (principal instanceof Error) {
    return new SystemWorkItemError("unavailable", principal)
  }
  return active && principal !== null
    ? SystemWorkActorValue.restore({ accountId, principalId: principal.id, kind: principal.kind })
    : new SystemWorkItemError("invalid")
}

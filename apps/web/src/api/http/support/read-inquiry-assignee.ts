import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { ReadSystemPrincipal } from "@open-base/core/system/identity/interface/queries/read-system-principal"
import { SystemAccountDirectory } from "@open-base/core/system/identity/interface/queries/system-account-directory"

/**
 * 問い合わせの担当者に指定された主体の種類と、アカウントが使えるかを読む。居なければ null。断るかは、再送かどうかと、
 * 担当者が替わったかを見分けた後にユースケースが決める。
 */
export async function readInquiryAssignee(c: Context, principalId: string) {
  const principal = await new ReadSystemPrincipal(c).execute({ principalId })
  if (principal instanceof Error) {
    return new UnavailableError("principal_directory_unavailable", undefined, { cause: principal })
  }
  if (principal === null) {
    return null
  }
  const account = await new SystemAccountDirectory(c).find(principal.accountId)
  if (account instanceof Error) {
    return new UnavailableError("principal_directory_unavailable", undefined, { cause: account })
  }
  return { kind: principal.kind, isActive: account?.status === "active" }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { RevokeDelegation } from "@open-base/core/approval/workflow/application/revoke-delegation"
import { DelegationRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/delegation.repository"
import { toHttpException } from "@/lib/to-http-exception"

/** 任せた本人が、判断の委任を取り消す。 */
export async function revokeApprovalDelegation(
  c: Context,
  input: Parameters<RevokeDelegation["execute"]>[0],
) {
  const revoked = await new RevokeDelegation(c, {
    delegationRepository: new DelegationRepository(c),
  }).execute(input)
  if (revoked instanceof ApplicationError) {
    throw toHttpException(revoked)
  }
}

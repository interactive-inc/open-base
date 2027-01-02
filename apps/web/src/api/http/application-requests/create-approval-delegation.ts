import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import { CreateDelegation } from "@open-base/core/approval/workflow/application/create-delegation"
import { DelegationRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/delegation.repository"
import { InternalError } from "@/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"

/** 本人の判断を、期間と手続き、必要なら申請の版も決めて別の人に任せる。 */
export async function createApprovalDelegation(
  c: Context,
  input: Parameters<CreateDelegation["execute"]>[0],
) {
  const created = await new CreateDelegation(c, {
    delegationRepository: new DelegationRepository(c),
  }).execute(input)
  if (created instanceof ApplicationError) {
    throw toHttpException(created)
  }
  if (created instanceof Error) {
    throw new InternalError("failed to create delegation", { cause: created })
  }
  return created
}

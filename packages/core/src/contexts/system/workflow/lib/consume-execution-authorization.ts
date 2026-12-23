import type { ProposalDigest } from "@open-base/core/system/workflow/lib/system-case-reference"
import { ExecutionAuthorizationEntity } from "@open-base/core/system/workflow/domain/entities/execution-authorization.entity"
import type { ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/execution-authorization-snapshot"

/** 別の業務から受け取る許可は値として再検証する。消費の確定は保存先の版照合と同じ一括更新で行う。 */
export function consumeExecutionAuthorizationSnapshot(
  grant: ExecutionAuthorizationSnapshot,
  digest: ProposalDigest,
  at: Date,
) {
  const authorization = ExecutionAuthorizationEntity.create({
    id: grant.id,
    caseId: grant.caseId,
    operationKey: grant.operationKey,
    proposalDigest: grant.proposalDigest,
    grantedToAccountId: grant.grantedToAccountId,
    grantedAt: grant.grantedAt,
    expiresAt: grant.expiresAt,
    usedAt: grant.usedAt,
  })
  if (authorization instanceof Error) {
    return authorization
  }
  const used = authorization.use(digest, at)
  if (used instanceof Error) {
    return used
  }
  return Object.freeze({
    id: used.id,
    caseId: used.caseId,
    operationKey: used.operationKey,
    proposalDigest: used.proposalDigest,
    grantedToAccountId: used.grantedToAccountId,
    grantedAt: used.grantedAt,
    expiresAt: used.expiresAt,
    usedAt: used.usedAt,
  })
}

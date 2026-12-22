import type { ProposalDigest } from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import { ExecutionAuthorizationEntity } from "@open-base/core/system/workflow/domain/entities/execution-authorization.entity"
import type { ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/lib/cases/execution-authorization-snapshot"

/** 別の業務から受け取る許可は値として再検証する。消費の確定は保存先の版照合と同じ一括更新で行う。 */
export function consumeExecutionAuthorizationSnapshot(
  grant: ExecutionAuthorizationSnapshot,
  digest: ProposalDigest,
  at: Date,
) {
  const id = grant.id
  const caseId = grant.caseId
  const operationKey = grant.operationKey
  const proposalDigest = grant.proposalDigest
  const grantedToAccountId = grant.grantedToAccountId
  const grantedAt = grant.grantedAt
  const expiresAt = grant.expiresAt
  const usedAt = grant.usedAt
  const authorization = ExecutionAuthorizationEntity.create({
    id,
    caseId,
    operationKey,
    proposalDigest,
    grantedToAccountId,
    grantedAt,
    expiresAt,
    usedAt,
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

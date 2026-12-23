import { ExecutionAuthorizationEntity } from "@open-base/core/system/workflow/domain/entities/execution-authorization.entity"

export type ExecutionAuthorizationSnapshot = Readonly<
  Pick<
    ExecutionAuthorizationEntity,
    | "caseId"
    | "expiresAt"
    | "grantedAt"
    | "grantedToAccountId"
    | "id"
    | "operationKey"
    | "proposalDigest"
    | "usedAt"
  >
>

export function restoreExecutionAuthorizationSnapshot(
  ...input: Parameters<typeof ExecutionAuthorizationEntity.create>
) {
  const record = ExecutionAuthorizationEntity.create(...input)
  if (record instanceof Error) {
    return record
  }
  return Object.freeze({
    caseId: record.caseId,
    get expiresAt() {
      return record.expiresAt
    },
    get grantedAt() {
      return record.grantedAt
    },
    grantedToAccountId: record.grantedToAccountId,
    id: record.id,
    operationKey: record.operationKey,
    proposalDigest: record.proposalDigest,

    get usedAt() {
      return record.usedAt
    },
  } satisfies ExecutionAuthorizationSnapshot)
}

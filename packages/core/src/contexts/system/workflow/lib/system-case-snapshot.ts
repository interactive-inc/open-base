import { SystemCaseEntity } from "@open-base/core/system/workflow/domain/entities/system-case.entity"

export type SystemCaseSnapshot = Readonly<
  Pick<
    SystemCaseEntity,
    | "createdAt"
    | "createdByAccountId"
    | "id"
    | "proposalDigest"
    | "status"
    | "subject"
    | "updatedAt"
  >
>

export function restoreSystemCaseSnapshot(...input: Parameters<typeof SystemCaseEntity.create>) {
  const record = SystemCaseEntity.create(...input)
  if (record instanceof Error) {
    return record
  }
  return Object.freeze({
    get createdAt() {
      return record.createdAt
    },
    createdByAccountId: record.createdByAccountId,
    id: record.id,
    proposalDigest: record.proposalDigest,
    status: record.status,
    subject: record.subject,
    get updatedAt() {
      return record.updatedAt
    },
  } satisfies SystemCaseSnapshot)
}

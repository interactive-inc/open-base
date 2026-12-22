import { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"

export type ProposalSnapshot = Readonly<
  Pick<
    ProposalEntity,
    "bodyJson" | "createdAt" | "createdByAccountId" | "digest" | "id" | "seriesId" | "version"
  >
>

export async function restoreProposalSnapshot(...input: Parameters<typeof ProposalEntity.restore>) {
  const record = await ProposalEntity.restore(...input)
  if (record instanceof Error) {
    return record
  }
  return Object.freeze({
    bodyJson: record.bodyJson,
    get createdAt() {
      return record.createdAt
    },
    createdByAccountId: record.createdByAccountId,
    digest: record.digest,
    id: record.id,
    seriesId: record.seriesId,
    version: record.version,
  } satisfies ProposalSnapshot)
}

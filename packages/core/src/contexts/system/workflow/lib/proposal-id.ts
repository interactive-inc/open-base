import { z } from "zod"

export type ProposalId = z.infer<typeof proposalIdSchema>
export type ProposalSeriesId = z.infer<typeof proposalSeriesIdSchema>

export const proposalIdSchema = z.uuid().brand<"ProposalId">()

export const proposalSeriesIdSchema = z.uuid().brand<"ProposalSeriesId">()

/** 新しいSystem提案を識別するopaque IDを検証する。 */
export function createProposalId(id: string): ProposalId {
  return proposalIdSchema.parse(id)
}

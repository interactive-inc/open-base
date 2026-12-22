import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemD1ProposalAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-proposal.adapter"

/** Systemの提案・判断正本を読むquery口を開く。業務意味やCompany表示は組み立てない。 */
export const OpenSystemProposals: new (c: Context) => {
  readonly withVisibility: SystemD1ProposalAdapter["withVisibility"]
} = SystemD1ProposalAdapter

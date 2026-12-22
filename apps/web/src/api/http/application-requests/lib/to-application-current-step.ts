import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"

export function toApplicationCurrentStep(proposal: SystemProposalView): string | null {
  if (proposal.status === "returned") {
    return `returned:${proposal.lastTaskKey}`
  }
  return proposal.status === "pending" ? proposal.currentTaskKey : null
}

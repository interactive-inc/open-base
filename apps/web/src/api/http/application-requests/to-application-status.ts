import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"

export function toApplicationStatus(
  status: SystemProposalView["status"],
): "pending" | "approved" | "rejected" {
  if (status === "approved" || status === "executed") {
    return "approved"
  }
  if (status === "rejected") {
    return "rejected"
  }
  return "pending"
}

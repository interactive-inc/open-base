import type { SystemProposalStatus } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"

export function toApplicationStatus(
  status: SystemProposalStatus,
): "pending" | "approved" | "rejected" {
  if (status === "approved" || status === "executed") {
    return "approved"
  }
  if (status === "rejected") {
    return "rejected"
  }
  return "pending"
}

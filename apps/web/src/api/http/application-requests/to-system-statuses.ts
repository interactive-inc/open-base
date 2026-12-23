import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"

export function toSystemStatuses(
  status: "pending" | "approved" | "rejected" | undefined,
): ReadonlyArray<SystemProposalView["status"]> | null {
  if (status === "pending") {
    return ["pending", "returned"]
  }
  if (status === "approved") {
    return ["approved", "executed"]
  }
  if (status === "rejected") {
    return ["rejected"]
  }
  return null
}

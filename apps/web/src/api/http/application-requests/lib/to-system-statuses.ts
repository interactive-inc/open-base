import type { SystemProposalStatus } from "@open-base/core/system/workflow/domain/values/workflow/system-proposal-view.value"

export function toSystemStatuses(
  status: "pending" | "approved" | "rejected" | undefined,
): ReadonlyArray<SystemProposalStatus> | null {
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

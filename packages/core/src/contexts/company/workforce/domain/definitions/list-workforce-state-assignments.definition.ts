import type { WorkforceStateAt } from "@/contexts/company/workforce/domain/policies/resolve-workforce-state.policy"
import type { OrgAssignmentPeriod } from "@/contexts/company/workforce/domain/definitions/workforce-schedule.definition"

export function listWorkforceStateAssignments(
  state: WorkforceStateAt,
): ReadonlyArray<OrgAssignmentPeriod> {
  return [
    ...(state.primaryAssignment === null ? [] : [state.primaryAssignment]),
    ...state.concurrentAssignments,
  ]
}

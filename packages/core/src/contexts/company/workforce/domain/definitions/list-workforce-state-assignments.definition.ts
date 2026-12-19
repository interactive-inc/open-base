import type { WorkforceStateAt } from "@open-base/core/company/workforce/domain/policies/resolve-workforce-state.policy"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function listWorkforceStateAssignments(
  state: WorkforceStateAt,
): ReadonlyArray<OrgAssignmentPeriod> {
  return [
    ...(state.primaryAssignment === null ? [] : [state.primaryAssignment]),
    ...state.concurrentAssignments,
  ]
}

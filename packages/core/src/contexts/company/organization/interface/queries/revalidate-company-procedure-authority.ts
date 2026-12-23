import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemDecisionTaskView } from "@open-base/core/system/workflow/domain/values/system-decision-task-view.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyProcedureStep } from "@open-base/core/company/organization/domain/values/company-procedure-step.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ResolveCompanyProcedureApproverMatchesAdapter } from "@open-base/core/company/organization/infrastructure/adapters/resolve-company-procedure-approver-matches.adapter"
import { ResolveCompanyGovernanceTaskAdapter } from "@open-base/core/company/organization/infrastructure/adapters/resolve-company-governance-task.adapter"

/** 固定済みTaskの条件を判断時点の会社上の資格へ再適用する。 */
export class RevalidateCompanyProcedureAuthority {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async revalidate(
    input: Readonly<{
      step: CompanyProcedureStep
      representedAccountId: AccountIdValue["value"]
      subjectEmployeeId: EmployeeId | null
      targetDepartmentCode: string | null
      excludedEmployeeIds: ReadonlySet<EmployeeId>
      dueAt: Date | null
      decidedAt: Date
      payload?: unknown
      task?: SystemDecisionTaskView
    }>,
  ): Promise<boolean | Error> {
    if (input.step.governance_authority !== undefined) {
      if (input.task === undefined) {
        return new Error("frozen governance task is missing")
      }

      const resolved = await new ResolveCompanyGovernanceTaskAdapter(this.c).resolve({
        step: input.step,
        payload: input.payload,
        subjectEmployeeId: input.subjectEmployeeId,
        excludedEmployeeIds: input.excludedEmployeeIds,
        openedAt: input.task.openedAt,
        dueAt: input.task.dueAt,
        resolvedAt: input.decidedAt,
      })

      if (resolved instanceof Error) {
        return resolved
      }

      if (
        resolved.task.requiredApprovals !== input.task.requiredApprovals ||
        resolved.task.requiredParticipants !== input.task.requiredParticipants ||
        resolved.task.negativeDecisionRule !== input.task.negativeDecisionRule ||
        resolved.task.delegationPolicy !== input.task.delegationPolicy ||
        resolved.task.returnPolicy !== input.task.returnPolicy
      ) {
        return new Error("Company decision rules changed after task activation")
      }

      return resolved.task.candidates.some(
        (candidate) => candidate.accountId === input.representedAccountId,
      )
    }

    const includeEscalation = input.dueAt !== null && input.decidedAt >= input.dueAt

    const matches = await new ResolveCompanyProcedureApproverMatchesAdapter(
      this.c,
    ).resolveWorkflowApproverMatches({
      applicantEmployeeId: input.subjectEmployeeId,
      selectors: includeEscalation
        ? [...input.step.approvers, ...input.step.escalation_approvers]
        : input.step.approvers,
      resolvedAt: input.decidedAt.toISOString(),
      targetDepartmentCode: input.targetDepartmentCode,
    })

    if (matches instanceof Error) {
      return matches
    }

    return matches.some(
      (match) =>
        match.accountId === input.representedAccountId &&
        !input.excludedEmployeeIds.has(match.employeeId),
    )
  }
}

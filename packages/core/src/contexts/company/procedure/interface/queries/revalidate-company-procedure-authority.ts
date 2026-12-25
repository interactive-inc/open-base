import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import { ResolveCompanyProcedureApproverMatchesAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-approver-matches.adapter"
import { ResolveCompanyGovernanceTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-governance-task.adapter"

type Props = Readonly<{
  step: CompanyProcedureStep
  /** 段階を開いた時に固定した期限と、決め方の規則。 */
  task: Readonly<{
    openedAt: Date
    dueAt: Date | null
    requiredApprovals: number
    requiredParticipants: number
    negativeDecisionRule: "any-reject" | "approval-impossible"
    delegationPolicy: "allowed" | "forbidden"
    returnPolicy: "allowed" | "forbidden"
  }>
  payload: unknown
  /** 資格を持つはずの人。代理の判断では、委ねた人。 */
  representedAccountId: AccountIdValue["value"]
  authoritySubject: ProcedureAuthoritySubject
  decidedAt: Date
}>

/** 固定済みTaskの条件を判断時点の会社上の資格へ再適用する。 */
export class RevalidateCompanyProcedureAuthority {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean | Error> {
    if (props.step.governance_authority !== undefined) {
      const resolved = await new ResolveCompanyGovernanceTaskAdapter(this.c).resolve({
        step: props.step,
        payload: props.payload,
        subjectEmployeeId: props.authoritySubject.employeeId,
        excludedEmployeeIds: props.authoritySubject.excludedEmployeeIds,
        openedAt: props.task.openedAt,
        dueAt: props.task.dueAt,
        resolvedAt: props.decidedAt,
      })

      if (resolved instanceof Error) {
        return resolved
      }

      if (
        resolved.task.requiredApprovals !== props.task.requiredApprovals ||
        resolved.task.requiredParticipants !== props.task.requiredParticipants ||
        resolved.task.negativeDecisionRule !== props.task.negativeDecisionRule ||
        resolved.task.delegationPolicy !== props.task.delegationPolicy ||
        resolved.task.returnPolicy !== props.task.returnPolicy
      ) {
        return new Error("Company decision rules changed after task activation")
      }

      return resolved.task.candidates.some(
        (candidate) => candidate.accountId === props.representedAccountId,
      )
    }

    const includesEscalation = props.task.dueAt !== null && props.decidedAt >= props.task.dueAt

    const matches = await new ResolveCompanyProcedureApproverMatchesAdapter(this.c).execute({
      authoritySubject: props.authoritySubject,
      selectors: includesEscalation
        ? [...props.step.approvers, ...props.step.escalation_approvers]
        : props.step.approvers,
      resolvedAt: props.decidedAt.toISOString(),
    })

    if (matches instanceof Error) {
      return matches
    }

    return matches.some(
      (match) =>
        match.accountId === props.representedAccountId &&
        !props.authoritySubject.excludedEmployeeIds.has(match.employeeId),
    )
  }
}

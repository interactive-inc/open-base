import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConsolidateCompanyProcedureCandidatesService } from "@open-base/core/company/procedure/domain/services/consolidate-company-procedure-candidates.service"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import type { ProcedureAuthoritySubject } from "@open-base/core/company/procedure/domain/values/procedure-authority-subject.value"
import type { WorkflowStepCandidateSnapshot } from "@open-base/core/company/procedure/domain/values/workflow-step-candidate-snapshot.value"
import { CompanyProcedureDueAtService } from "@open-base/core/company/procedure/domain/services/company-procedure-due-at.service"
import { ResolveCompanyProcedureApproverMatchesAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-approver-matches.adapter"
import { UnresolvableWorkflowStepError } from "@open-base/core/company/procedure/domain/errors"

type WorkflowStepSnapshotDraft = Readonly<{
  requiredApprovals: number
  dueAt: string | null
  resolutionId: string
  candidates: ReadonlyArray<WorkflowStepCandidateSnapshot>
}>

type Props = Readonly<{
  step: CompanyProcedureStep
  authoritySubject: ProcedureAuthoritySubject
  openedAt: string
}>

/** 役割や責任で選ぶ段階の候補と必要な人数を、段階を開く時の会社から決める。 */
export class ResolveCompanyProcedureTaskSnapshotAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<WorkflowStepSnapshotDraft | Error> {
    const stepDueAt = new CompanyProcedureDueAtService().dueAt(props.openedAt, props.step.due_days)
    const includesEscalation = stepDueAt !== null && props.step.escalation_approvers.length > 0

    const matches = await new ResolveCompanyProcedureApproverMatchesAdapter(this.c).execute({
      authoritySubject: props.authoritySubject,
      selectors: includesEscalation
        ? [...props.step.approvers, ...props.step.escalation_approvers]
        : props.step.approvers,
      resolvedAt: props.openedAt,
    })

    if (matches instanceof Error) {
      return matches
    }

    const selection = new ConsolidateCompanyProcedureCandidatesService().resolve({
      step: props.step,
      matches,
      excludedEmployeeIds: props.authoritySubject.excludedEmployeeIds,
      resolvedAt: props.openedAt,
      dueAt: stepDueAt,
    })

    if (selection === null) {
      return new UnresolvableWorkflowStepError(props.step.key)
    }

    return {
      requiredApprovals: selection.requiredApprovals,
      dueAt: stepDueAt,
      resolutionId: this.c.var.uuid(),
      candidates: selection.candidates,
    }
  }
}

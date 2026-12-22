import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/talent/review/interface/ports/review-context"
import type { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { ReviewError } from "@open-base/core/talent/review/domain/errors"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/organization/interface/queries/revalidate-company-procedure-authority"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"

/** 固定した判断候補と現在の会社資格を照合し、委任先も同じ範囲だけを読めるようにする。 */
export class ReviewReadAuthorityAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(session: ReviewSession, sheet: ReviewSheetEntity) {
    if (sheet.approval === null) throw new ReviewError(403, "review_not_visible")
    const query = new OpenSystemProposals(this.c).withVisibility({
      visibleSubjectContexts: ["performance-review"],
    })
    const proposal = await query.findByNumber(sheet.approval.number)
    if (
      proposal instanceof Error ||
      proposal === null ||
      proposal.proposalId !== sheet.approval.proposal_id ||
      proposal.caseId !== sheet.approval.case_id
    )
      throw new ReviewError(403, "review_not_visible")
    const tasks = await query.listTasks(proposal.caseId)
    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(proposal.decisionPolicyJson))
    if (tasks instanceof Error || policy instanceof Error)
      throw new ReviewError(503, "review_authority_unavailable")
    const key = proposal.currentTaskKey ?? proposal.lastTaskKey
    const round = proposal.currentTaskRound ?? proposal.lastTaskRound
    const task = tasks.find((value) => value.key === key && value.round === round)
    const step = policy.workflow?.steps.find((value) => value.key === key)
    if (task === undefined || step === undefined) throw new ReviewError(403, "review_not_visible")
    const candidates = await query.listTaskCandidateAccountIds({
      caseId: proposal.caseId,
      taskKey: key,
      round,
      at: session.now(),
    })
    if (candidates instanceof Error) throw new ReviewError(503, "review_authority_unavailable")
    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [...candidates, session.actor.accountId, proposal.createdByAccountId],
      employeeCodes: [...step.approvers, ...step.escalation_approvers].flatMap((selector) =>
        selector.type === "employee" ? [selector.employee_code] : [],
      ),
    })
    if (guard instanceof Error) throw new ReviewError(503, "review_authority_unavailable")
    const delegation = candidates.includes(session.actor.accountId)
      ? null
      : await query.findDelegation({
          caseId: proposal.caseId,
          taskKey: key,
          round,
          actorAccountId: session.actor.accountId,
          candidateAccountIds: candidates,
          at: session.now(),
        })
    if (delegation instanceof Error) throw new ReviewError(503, "review_authority_unavailable")
    if (
      !candidates.includes(session.actor.accountId) &&
      (delegation === null || !step.allow_delegation || task.delegationPolicy === "forbidden")
    )
      throw new ReviewError(403, "review_not_visible")
    const representedAccountId = delegation?.representedAccountId ?? session.actor.accountId
    const people = await new OpenCompanyEmployeeDirectory(this.c).findForAccountIds([
      representedAccountId,
    ])
    if (people instanceof Error) throw new ReviewError(503, "review_authority_unavailable")
    const represented = people.find((person) => person.accountId === representedAccountId)?.employee
    if (represented?.employment?.status !== "ACTIVE" || represented.id === sheet.employeeId)
      throw new ReviewError(403, "review_not_visible")
    const subjectEmployeeId = restoreOpaqueWorkforceId("employee", sheet.employeeId)
    const valid = await new RevalidateCompanyProcedureAuthority(this.c).revalidate({
      step,
      task,
      payload: JSON.parse(proposal.bodyJson),
      representedAccountId,
      subjectEmployeeId,
      targetDepartmentCode: null,
      excludedEmployeeIds: new Set([subjectEmployeeId]),
      dueAt: task.dueAt,
      decidedAt: session.now(),
    })
    if (valid !== true) throw new ReviewError(403, "review_not_visible")
    return [guard]
  }
}

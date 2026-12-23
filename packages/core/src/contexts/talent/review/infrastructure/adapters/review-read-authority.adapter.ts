import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/talent/review/domain/values/review-session.value"
import type { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/organization/interface/queries/revalidate-company-procedure-authority"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"

/** 固定した判断候補と現在の会社資格を照合し、委任先も同じ範囲だけを読めるようにする。 */
export class ReviewReadAuthorityAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(session: ReviewSession, sheet: ReviewSheetEntity) {
    if (sheet.approval === null) {
      return new ForbiddenError("review_not_visible")
    }

    const query = new SystemProposals(this.c).withVisibility({
      visibleSubjectContexts: ["performance-review"],
    })

    const proposal = await query.findByNumber(sheet.approval.number)

    if (
      proposal instanceof Error ||
      proposal === null ||
      proposal.proposalId !== sheet.approval.proposal_id ||
      proposal.caseId !== sheet.approval.case_id
    ) {
      return new ForbiddenError("review_not_visible")
    }

    const tasks = await query.listTasks(proposal.caseId)
    const policy = CompanyProcedureDecisionValue.parse(JSON.parse(proposal.decisionPolicyJson))

    if (tasks instanceof Error || policy instanceof Error) {
      return new UnavailableError("review_authority_unavailable")
    }

    const key = proposal.currentTaskKey ?? proposal.lastTaskKey
    const round = proposal.currentTaskRound ?? proposal.lastTaskRound
    const task = tasks.find((value) => value.key === key && value.round === round)
    const step = policy.workflow?.steps.find((value) => value.key === key)

    if (task === undefined || step === undefined) {
      return new ForbiddenError("review_not_visible")
    }

    const candidates = await query.listTaskCandidateAccountIds({
      caseId: proposal.caseId,
      taskKey: key,
      round,
      at: session.now(),
    })

    if (candidates instanceof Error) {
      return new UnavailableError("review_authority_unavailable", undefined, { cause: candidates })
    }

    const guard = await new CompanyAuthoritySnapshotGuard(this.c).execute({
      accountIds: [...candidates, session.actor.accountId, proposal.createdByAccountId],
      employeeCodes: [...step.approvers, ...step.escalation_approvers].flatMap((selector) =>
        selector.type === "employee" ? [selector.employee_code] : [],
      ),
    })

    if (guard instanceof Error) {
      return new UnavailableError("review_authority_unavailable", undefined, { cause: guard })
    }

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

    if (delegation instanceof Error) {
      return new UnavailableError("review_authority_unavailable", undefined, { cause: delegation })
    }

    if (
      !candidates.includes(session.actor.accountId) &&
      (delegation === null || !step.allow_delegation || task.delegationPolicy === "forbidden")
    ) {
      return new ForbiddenError("review_not_visible")
    }

    const representedAccountId = delegation?.representedAccountId ?? session.actor.accountId

    const people = await new CompanyEmployeeDirectory(this.c).findForAccountIds([
      representedAccountId,
    ])

    if (people instanceof Error) {
      return new UnavailableError("review_authority_unavailable", undefined, { cause: people })
    }

    const represented = people.find((person) => person.accountId === representedAccountId)?.employee

    if (represented?.employment?.status !== "ACTIVE" || represented.id === sheet.employeeId) {
      return new ForbiddenError("review_not_visible")
    }

    const subjectEmployeeId = WorkforceIdValue.restoreOpaque("employee", sheet.employeeId)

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

    if (valid !== true) {
      return new ForbiddenError("review_not_visible")
    }

    return [guard]
  }
}

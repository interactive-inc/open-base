import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/talent/review/domain/values/review-session.value"
import type { ReviewSheetEntity } from "@open-base/core/talent/review/domain/entities/review-sheet.entity"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { CompanyAuthoritySnapshotGuard } from "@open-base/core/company/organization/interface/queries/company-authority-snapshot-guard"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import { RevalidateCompanyProcedureAuthority } from "@open-base/core/company/procedure/interface/queries/revalidate-company-procedure-authority"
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
      employeeCodes: policy.employeeCodes,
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
      proposal.createdByAccountId,
    ])

    if (people instanceof Error) {
      return new UnavailableError("review_authority_unavailable", undefined, { cause: people })
    }

    // 判断できる人と同じ範囲にする。休職している人も、判断をほかの人に任せられる。
    const employed = new Map(
      people
        .filter((person) =>
          ["ACTIVE", "ON_LEAVE"].includes(person.employee.employment?.status ?? ""),
        )
        .map((person) => [person.accountId, person.employee]),
    )

    const represented = employed.get(representedAccountId)

    if (represented === undefined || represented.id === sheet.employeeId) {
      return new ForbiddenError("review_not_visible")
    }

    // 出した人が退職すると、上長を引く相手が居ないので今の資格を確かめられない。却下して片付けられるように、段階を
    // 開いた時に固定した候補には、判断を待つ間だけ見せる。
    if (proposal.status === "pending" && !employed.has(proposal.createdByAccountId)) {
      return [guard]
    }

    const subjectEmployeeId = WorkforceIdValue.restore("employee", sheet.employeeId)

    const valid = await new RevalidateCompanyProcedureAuthority(this.c).execute({
      step,
      task,
      payload: JSON.parse(proposal.bodyJson),
      representedAccountId,
      authoritySubject: {
        employeeId: subjectEmployeeId,
        departmentCode: null,
        excludedEmployeeIds: new Set([subjectEmployeeId]),
      },
      decidedAt: session.now(),
    })

    if (valid !== true) {
      return new ForbiddenError("review_not_visible")
    }

    return [guard]
  }
}

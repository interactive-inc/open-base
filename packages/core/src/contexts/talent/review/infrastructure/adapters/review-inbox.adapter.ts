import { ApplicationError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/talent/review/interface/ports/review-context"
import {
  REVIEW_COMPLETION_KEYS,
  ReviewAccessAdapter,
} from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { AuthorizeCompanyProcedureDecision } from "@open-base/core/company/organization/interface/queries/authorize-company-procedure-decision"
import { CompanyOperationError } from "@open-base/core/company/kernel/domain/errors"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"

/** Systemの担当案件を、現在も判断資格のある評価シートだけへ絞るread model。 */
export class ReviewInboxAdapter {
  constructor(private readonly c: Context) {}
  async list(session: ReviewSession, limit: number, offset: number, cycleId?: string) {
    const access = await new ReviewAccessAdapter(this.c).prepare(session, "review:read")

    if (access instanceof ApplicationError) {
      return access
    }

    const proposals = await new OpenSystemProposals(this.c)
      .withVisibility({ visibleCompletionOperationKeys: [...REVIEW_COMPLETION_KEYS] })
      .list({
        creatorAccountIds: null,
        actorAccountId: session.actor.accountId,
        statuses: ["pending"],
        procedureKey: null,
        createdFrom: null,
        createdTo: null,
        includeCancelled: false,
        sort: "created_at_asc",
        limit,
        offset,
        at: session.now(),
      })

    if (proposals instanceof Error) {
      return new UnavailableError("review_inbox_unavailable", undefined, { cause: proposals })
    }

    const data = [],
      guards = [...access.guards],
      repository = new ReviewSheetRepository(this.c)

    for (const proposal of proposals.proposals) {
      const payload: unknown = JSON.parse(proposal.bodyJson)

      if (
        typeof payload !== "object" ||
        payload === null ||
        !("sheet_id" in payload) ||
        typeof payload.sheet_id !== "string"
      ) {
        continue
      }

      const sheet = await repository.find(payload.sheet_id)

      if (sheet instanceof ApplicationError) {
        return sheet
      }

      if (
        sheet === null ||
        sheet.approval?.proposal_id !== proposal.proposalId ||
        (cycleId !== undefined && sheet.cycleId !== cycleId)
      ) {
        continue
      }

      const target = {
        proposal_version: proposal.version,
        proposal_digest: proposal.digest,
        task_key: proposal.currentTaskKey!,
        task_round: proposal.currentTaskRound!,
      }

      const caseGuard = await new RequireSystemCaseAccess(this.c).prepare({
        caseId: proposal.caseId,
        accountId: session.actor.accountId,
        at: session.now(),
      })

      if (caseGuard instanceof Error) {
        return new UnavailableError("review_authority_unavailable", undefined, { cause: caseGuard })
      }

      const prepared = await new AuthorizeCompanyProcedureDecision(this.c).execute({
        proposal,
        decisionTarget: {
          proposalVersion: target.proposal_version,
          proposalDigest: target.proposal_digest,
          taskKey: target.task_key,
          taskRound: target.task_round,
        },
        actorAccountId: session.actor.accountId,
        actorEmployeeId: session.actor.employeeId,
        subjectEmployeeId: sheet.employeeId as typeof session.actor.employeeId,
        targetDepartmentCode: null,
        excludedEmployeeIds: new Set([sheet.employeeId as typeof session.actor.employeeId]),
        action: "approve",
        decidedAt: session.now(),
      })

      if (prepared instanceof CompanyOperationError) {
        continue
      }

      guards.push(
        caseGuard(session.now()),
        ...prepared.guards,
        repository.guard(sheet.id, sheet.revision),
      )

      data.push({
        id: sheet.id,
        cycle_id: sheet.cycleId,
        owner_account_id: sheet.ownerAccountId,
        employee_id: sheet.employeeId,
        revision: sheet.revision,
        status: sheet.status,
        goals: sheet.goals,
        evaluation_policy: sheet.evaluationPolicy,
        self_assessments: sheet.selfAssessments,
        approval: sheet.approval,
        created_at: sheet.createdAt,
        updated_at: sheet.updatedAt,
        decision_target: target,
      })
    }

    const changed = await repository.verify(guards)

    if (changed) {
      return changed
    }

    return {
      data,
      limit,
      offset,
      next_offset: offset + limit < proposals.total ? offset + limit : null,
    }
  }
}

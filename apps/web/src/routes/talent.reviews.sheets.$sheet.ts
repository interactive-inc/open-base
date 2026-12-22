import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import {
  ReviewAccessAdapter,
  REVIEW_COMPLETION_KEYS,
} from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { reviewContext } from "@/lib/review/http/review-context"
import { sheetParams } from "@/lib/review/http/review-input.schema"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"

// @authorization service - 本人または現在の判断資格を持つ評価者にだけ開示する
export const GET = factory.createHandlers(zValidator("param", sheetParams), async (c) => {
  const context = reviewContext(c),
    repository = new ReviewSheetRepository(c),
    { sheet: id } = c.req.valid("param")
  const sheet = await repository.find(id)
  if (sheet instanceof ApplicationError) {
    throw toHttpException(sheet)
  }
  if (sheet === null) {
    throw new HTTPException(404, { message: "sheet_not_found" })
  }
  const reviewAccessAdapter = new ReviewAccessAdapter(c)
  const access = await reviewAccessAdapter.read(context, sheet)
  if (access instanceof ApplicationError) {
    throw toHttpException(access)
  }
  let proposal = null
  if (!(sheet.approval === null)) {
    const openSystemProposals = new OpenSystemProposals(c)
    proposal = await openSystemProposals
      .withVisibility({ visibleCompletionOperationKeys: [...REVIEW_COMPLETION_KEYS] })
      .findByNumber(sheet.approval.number)
  }
  if (
    sheet.approval !== null &&
    (proposal === null ||
      (!(proposal instanceof Error) &&
        (proposal.proposalId !== sheet.approval.proposal_id ||
          proposal.caseId !== sheet.approval.case_id)))
  ) {
    throw new HTTPException(503, { message: "approval_reference_invalid" })
  }
  if (proposal instanceof Error) {
    throw new HTTPException(503, { message: "approval_unavailable" })
  }
  const target =
    proposal?.status === "pending"
      ? {
          proposal_version: proposal.version,
          proposal_digest: proposal.digest,
          task_key: proposal.currentTaskKey,
          task_round: proposal.currentTaskRound,
        }
      : null
  const summary =
    sheet.selfAssessments.length === 0 ? null : sheet.summarizeAssessments(sheet.selfAssessments)
  if (summary instanceof ApplicationError) {
    throw toHttpException(summary)
  }
  const changed = await repository.verify([...access.guards, repository.guard(id, sheet.revision)])
  if (changed) {
    throw toHttpException(changed)
  }
  const result = {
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
    self_evaluation_summary: summary,
  }
  return c.json(result)
})

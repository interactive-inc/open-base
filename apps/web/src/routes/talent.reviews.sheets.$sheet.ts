import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewSheetRepository } from "@open-base/core/review/review/infrastructure/repositories/review-sheet.repository"
import { ReviewPhaseValue } from "@open-base/core/review/review/domain/values/review-phase.value"
import { ReviewAccessAdapter } from "@open-base/core/review/review/infrastructure/adapters/review-access.adapter"
import { reviewSheetResponse } from "@/api/http/talent/review-sheet-response"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { z } from "zod"

const sheetParams = z.strictObject({ sheet: z.uuid().lowercase() })

// @authorization service - 本人または現在の判断資格を持つ評価者にだけ開示する
export const GET = factory.createHandlers(zValidator("param", sheetParams), async (c) => {
  const { session, context } = await requireReviewAccess(c, "review:read")
  const repository = new ReviewSheetRepository(context)
  const { sheet: id } = c.req.valid("param")
  const sheet = await repository.find(id)
  if (sheet instanceof ApplicationError) {
    throw toHttpException(sheet)
  }
  if (sheet === null) {
    throw new HTTPException(404, { message: "sheet_not_found" })
  }
  const reviewAccessAdapter = new ReviewAccessAdapter(context)
  const guards = await reviewAccessAdapter.read(session, sheet)
  if (guards instanceof ApplicationError) {
    throw toHttpException(guards)
  }
  let proposal = null
  if (!(sheet.approval === null)) {
    const openSystemProposals = new SystemProposals(context)
    proposal = await openSystemProposals
      .withVisibility({
        visibleCompletionOperationKeys: ReviewPhaseValue.all().map(
          (phase) => phase.completionOperationKey,
        ),
      })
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
  const changed = await repository.verify([...guards, repository.guard(id, sheet.revision)])
  if (changed) {
    throw toHttpException(changed)
  }
  const result = {
    ...reviewSheetResponse(sheet),
    decision_target: target,
    self_evaluation_summary: summary,
  }
  return c.json(result)
})

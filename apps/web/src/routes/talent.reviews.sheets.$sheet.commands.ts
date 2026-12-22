import { requireBrowserDecision } from "@/api/http/decisions/require-browser-decision"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { ChangeReviewSheet } from "@open-base/core/talent/review/application/change-review-sheet"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { reviewCommandRules } from "@open-base/core/talent/review/lib/review-command-rules"
import {
  reviewContext,
  reviewCommand,
  reviewResult,
  sheetParams,
} from "@/lib/review/http/review-runtime"

// @authorization service - 本人の変更と会社上の判断資格をapplicationで合成する。判断はブラウザーのサインインに限る
export const POST = factory.createHandlers(
  zValidator("param", sheetParams),
  zValidator("json", reviewCommandRules.reviewCommandSchema),
  async (c) => {
    const input = c.req.valid("json"),
      { sheet: id } = c.req.valid("param")
    // 判断だけは、人がブラウザーでサインインした画面からの要求に限る。
    if (input.operation === "decide") requireBrowserDecision(c, "review_sheet", id)
    const context = reviewContext(c),
      command = await reviewCommand(c, input.operation, input, id)
    const result = await reviewResult(async () => {
      const reviewSheetRepository = new ReviewSheetRepository(c)
      const reviewAccessAdapter = new ReviewAccessAdapter(c)
      const reviewWorkflowAdapter = new ReviewWorkflowAdapter(c)
      const changeReviewSheet = new ChangeReviewSheet(c, {
        reviewSheetRepository,
        reviewAccessAdapter,
        reviewWorkflowAdapter,
        session: context,
      })
      return await changeReviewSheet.execute({ id, ...input, command })
    })
    return c.json(result)
  },
)

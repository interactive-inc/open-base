import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { requireBrowserDecision } from "@/api/http/auth/require-browser-decision"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { ChangeReviewSheet } from "@open-base/core/talent/review/application/change-review-sheet"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { reviewSheetResponse } from "@/api/http/talent/review-sheet-response"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { reviewCommand } from "@/api/http/talent/review-command"
import { reviewCommandSchema } from "@/api/http/talent/review-command-input"
import { z } from "zod"

const sheetParams = z.strictObject({ sheet: z.uuid().lowercase() })

// @authorization service - 本人の変更と会社上の判断資格をapplicationで合成する。判断はブラウザーのサインインに限る
export const POST = factory.createHandlers(
  zValidator("param", sheetParams),
  zValidator("json", reviewCommandSchema),
  async (c) => {
    const input = c.req.valid("json"),
      { sheet: id } = c.req.valid("param")
    // 判断だけは、人がブラウザーでサインインした画面からの要求に限る。
    if (input.operation === "decide") {
      requireBrowserDecision(c, "review_sheet", id)
    }
    const { session, context } = await requireReviewAccess(
      c,
      input.operation === "decide" ? "review:decide" : "review:write",
    )
    const command = await reviewCommand(c, input.operation, input, id)
    const reviewSheetRepository = new ReviewSheetRepository(context)
    const reviewAccessAdapter = new ReviewAccessAdapter(context)
    const reviewWorkflowAdapter = new ReviewWorkflowAdapter(context)
    const changeReviewSheet = new ChangeReviewSheet(context, {
      reviewSheetRepository,
      reviewAccessAdapter,
      reviewWorkflowAdapter,
    })
    const result = await changeReviewSheet.execute({ id, ...input, command, session })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(reviewSheetResponse(result))
  },
)

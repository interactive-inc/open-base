import { requireBrowserDecision } from "@/api/http/decisions/require-browser-decision"
import { createFactory } from "hono/factory"
import { zValidator } from "@hono/zod-validator"
import type { HonoEnv } from "@/bindings"
import { ChangeReviewSheet } from "@/contexts/people/reviews/application/change-review-sheet"
import { ReviewSheetRepository } from "@/contexts/people/reviews/infrastructure/repositories/review-sheet.repository"
import { ReviewAccessAdapter } from "@/contexts/people/reviews/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@/contexts/people/reviews/infrastructure/adapters/review-workflow.adapter"
import { reviewCommandSchema } from "@/contexts/people/reviews/domain/values/review-command.value"
import {
  reviewContext,
  reviewCommand,
  reviewResult,
  sheetParams,
} from "@/lib/reviews/http/review-runtime"

const factory = createFactory<HonoEnv>()
// @authorization service - 本人の変更と会社上の判断資格をapplicationで合成する。判断はブラウザーのサインインに限る
export const POST = factory.createHandlers(
  zValidator("param", sheetParams),
  zValidator("json", reviewCommandSchema),
  async (c) => {
    const input = c.req.valid("json"),
      { sheet: id } = c.req.valid("param")
    // 判断だけは、人がブラウザーでサインインした画面からの要求に限る。
    if (input.operation === "decide") requireBrowserDecision(c, "review_sheet", id)
    const context = reviewContext(c),
      command = await reviewCommand(c, input.operation, input, id)
    return c.json(
      await reviewResult(() =>
        new ChangeReviewSheet({
          repository: new ReviewSheetRepository(context),
          access: new ReviewAccessAdapter(context),
          workflow: new ReviewWorkflowAdapter(context),
          accountId: context.actor.accountId,
          now: context.now,
        }).run(id, input, command),
      ),
    )
  },
)

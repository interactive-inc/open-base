import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { CreateReviewCycle } from "@open-base/core/talent/review/application/create-review-cycle"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { reviewCycleResponse } from "@/api/http/talent/review-cycle-response"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { reviewCommand } from "@/api/http/talent/review-command"
import { reviewPaginationSchema } from "@/api/http/talent/review-page-query"
import { createReviewCycleSchema } from "@/api/http/talent/review-cycle-input"

// @authorization permission - 評価を読む操作能力と現在の在籍を検査する
export const GET = factory.createHandlers(
  zValidator("query", reviewPaginationSchema),
  async (c) => {
    const { context } = await requireReviewAccess(c, "review:read")
    const query = c.req.valid("query")
    const reviewCycleRepository = new ReviewCycleRepository(context)
    const cycles = await reviewCycleRepository.list(query.limit, query.offset)
    if (cycles instanceof ApplicationError) {
      throw toHttpException(cycles)
    }
    await context.env.DB.batch([...context.var.revisions.access.guards])
    const result = {
      data: cycles.map(reviewCycleResponse),
      limit: query.limit,
      offset: query.offset,
      next_offset: cycles.length === query.limit ? query.offset + query.limit : null,
    }
    return c.json(result)
  },
)
// @authorization permission - 評価期間と承認規程の管理権限を検査する
export const POST = factory.createHandlers(
  zValidator("json", createReviewCycleSchema),
  async (c) => {
    const { session, context } = await requireReviewAccess(c, "review:manage")
    const input = c.req.valid("json")
    const command = await reviewCommand(c, "create_cycle", input, input.id)
    const reviewCycleRepository = new ReviewCycleRepository(context)
    const reviewWorkflowAdapter = new ReviewWorkflowAdapter(context)
    const createReviewCycle = new CreateReviewCycle(context, {
      reviewCycleRepository,
      reviewWorkflowAdapter,
    })
    const result = await createReviewCycle.execute({ ...input, command, session })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(reviewCycleResponse(result), 201)
  },
)

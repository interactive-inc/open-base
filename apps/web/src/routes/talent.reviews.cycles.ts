import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { CreateReviewCycle } from "@open-base/core/talent/review/application/create-review-cycle"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { reviewContext } from "@/lib/review/http/review-context"
import { reviewCommand } from "@/lib/review/http/review-command"
import {
  reviewPaginationSchema,
  createReviewCycleSchema,
} from "@/lib/review/http/review-input.schema"

// @authorization permission - 評価を読む操作能力と現在の在籍を検査する
export const GET = factory.createHandlers(
  zValidator("query", reviewPaginationSchema),
  async (c) => {
    const context = reviewContext(c),
      query = c.req.valid("query")
    const reviewAccessAdapter = new ReviewAccessAdapter(c)
    const access = await reviewAccessAdapter.prepare(context, "review:read")
    if (access instanceof ApplicationError) {
      throw toHttpException(access)
    }
    const reviewCycleRepository = new ReviewCycleRepository(c)
    const data = await reviewCycleRepository.list(query.limit, query.offset)
    if (data instanceof ApplicationError) {
      throw toHttpException(data)
    }
    await context.env.DB.batch(access.guards)
    const result = {
      data,
      limit: query.limit,
      offset: query.offset,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    }
    return c.json(result)
  },
)
// @authorization permission - 評価期間と承認規程の管理権限を検査する
export const POST = factory.createHandlers(
  zValidator("json", createReviewCycleSchema),
  async (c) => {
    const context = reviewContext(c),
      input = c.req.valid("json")
    const command = await reviewCommand(c, "create_cycle", input, input.id)
    const reviewCycleRepository = new ReviewCycleRepository(c)
    const reviewAccessAdapter = new ReviewAccessAdapter(c)
    const reviewWorkflowAdapter = new ReviewWorkflowAdapter(c)
    const createReviewCycle = new CreateReviewCycle(c, {
      reviewCycleRepository,
      reviewAccessAdapter,
      reviewWorkflowAdapter,
      session: context,
    })
    const result = await createReviewCycle.execute({ ...input, command })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result, 201)
  },
)

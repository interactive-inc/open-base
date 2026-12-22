import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { CreateReviewCycle } from "@open-base/core/talent/review/application/create-review-cycle"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { ReviewWorkflowAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-workflow.adapter"
import { createReviewCycleSchema } from "@/lib/review/http/review-input.schema"
import {
  reviewContext,
  reviewCommand,
  reviewResult,
  reviewPaginationSchema,
} from "@/lib/review/http/review-runtime"

// @authorization permission - 評価を読む操作能力と現在の在籍を検査する
export const GET = factory.createHandlers(
  zValidator("query", reviewPaginationSchema),
  async (c) => {
    const context = reviewContext(c),
      query = c.req.valid("query")
    const result = await reviewResult(async () => {
      const reviewAccessAdapter = new ReviewAccessAdapter(c)
      const access = await reviewAccessAdapter.prepare(context, "review:read")
      const reviewCycleRepository = new ReviewCycleRepository(c)
      const data = await reviewCycleRepository.list(query.limit, query.offset)
      await context.env.DB.batch(access.guards)
      return {
        data,
        limit: query.limit,
        offset: query.offset,
        next_offset: data.length === query.limit ? query.offset + query.limit : null,
      }
    })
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
    const result = await reviewResult(async () => {
      const reviewCycleRepository = new ReviewCycleRepository(c)
      const reviewAccessAdapter = new ReviewAccessAdapter(c)
      const reviewWorkflowAdapter = new ReviewWorkflowAdapter(c)
      const createReviewCycle = new CreateReviewCycle(c, {
        reviewCycleRepository,
        reviewAccessAdapter,
        reviewWorkflowAdapter,
        session: context,
      })
      return await createReviewCycle.execute({ ...input, command })
    })
    return c.json(result, 201)
  },
)

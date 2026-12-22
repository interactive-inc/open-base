import { ReviewInboxAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-inbox.adapter"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { CreateReviewSheet } from "@open-base/core/talent/review/application/create-review-sheet"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { createReviewSheetSchema } from "@/lib/review/http/review-input.schema"
import {
  reviewContext,
  reviewCommand,
  reviewResult,
  reviewPaginationSchema,
} from "@/lib/review/http/review-runtime"

// @authorization owner - 通常は本人だけを一覧し、全社の閲覧には別の権限を要求する
export const GET = factory.createHandlers(
  zValidator(
    "query",
    reviewPaginationSchema.extend({
      cycle_id: z.uuid().optional(),
      scope: z.enum(["mine", "all", "inbox"]).default("mine"),
    }),
  ),
  async (c) => {
    const context = reviewContext(c),
      query = c.req.valid("query")
    const result = await reviewResult(async () => {
      if (query.scope === "inbox") {
        const reviewInboxAdapter = new ReviewInboxAdapter(c)
        return reviewInboxAdapter.list(context, query.limit, query.offset, query.cycle_id)
      }
      const reviewAccessAdapter = new ReviewAccessAdapter(c)
      const access = await reviewAccessAdapter.prepare(
        context,
        query.scope === "all" ? "review:read:all" : "review:read",
      )
      const repository = new ReviewSheetRepository(c)
      const data = await repository.list(
        context.actor.accountId,
        query.cycle_id,
        query.scope === "all",
        query.limit,
        query.offset,
      )
      await repository.verify(access.guards)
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
// @authorization owner - 認証済みの本人を所有者として評価シートを作る
export const POST = factory.createHandlers(
  zValidator("json", createReviewSheetSchema),
  async (c) => {
    const context = reviewContext(c),
      input = c.req.valid("json"),
      command = await reviewCommand(c, "create_sheet", input, input.id)
    const result = await reviewResult(async () => {
      const reviewSheetRepository = new ReviewSheetRepository(c)
      const cyclesRepository = new ReviewCycleRepository(c)
      const reviewAccessAdapter = new ReviewAccessAdapter(c)
      const createReviewSheet = new CreateReviewSheet(c, {
        reviewSheetRepository,
        cyclesRepository,
        reviewAccessAdapter,
        session: context,
      })
      return await createReviewSheet.execute({ ...input, command })
    })
    return c.json(result, 201)
  },
)

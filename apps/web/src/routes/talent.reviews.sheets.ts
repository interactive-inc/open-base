import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ReviewInboxAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-inbox.adapter"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { CreateReviewSheet } from "@open-base/core/talent/review/application/create-review-sheet"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewCycleRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-cycle.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { reviewSheetResponse } from "@/api/http/talent/review-sheet-response"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { reviewCommand } from "@/api/http/talent/review-command"
import { reviewPaginationSchema } from "@/api/http/talent/review-page-query"
import { createReviewSheetSchema } from "@/api/http/talent/review-sheet-input"

// @authorization owner - 通常は本人だけを一覧し、全社の閲覧には別の権限を要求する
export const GET = factory.createHandlers(
  zValidator(
    "query",
    reviewPaginationSchema.extend({
      cycle_id: z.uuid().lowercase().optional(),
      scope: z.enum(["mine", "all", "inbox"]).default("mine"),
    }),
  ),
  async (c) => {
    const query = c.req.valid("query")
    const { session, context } = await requireReviewAccess(
      c,
      query.scope === "all" ? "review:read:all" : "review:read",
    )
    if (query.scope === "inbox") {
      const reviewInboxAdapter = new ReviewInboxAdapter(context)
      const inbox = await reviewInboxAdapter.execute({
        session,
        cycleId: query.cycle_id,
        limit: query.limit,
        offset: query.offset,
      })
      if (inbox instanceof ApplicationError) {
        throw toHttpException(inbox)
      }
      return c.json({
        data: inbox.data.map((entry) => ({
          ...reviewSheetResponse(entry.sheet),
          decision_target: entry.decision_target,
        })),
        limit: query.limit,
        offset: query.offset,
        next_offset: inbox.next_offset,
      })
    }
    const repository = new ReviewSheetRepository(context)
    const sheets = await repository.list(
      session.actor.accountId,
      query.cycle_id,
      query.scope === "all",
      query.limit,
      query.offset,
    )
    if (sheets instanceof ApplicationError) {
      throw toHttpException(sheets)
    }
    const changed = await repository.verify([])
    if (changed) {
      throw toHttpException(changed)
    }
    const result = {
      data: sheets.map(reviewSheetResponse),
      limit: query.limit,
      offset: query.offset,
      next_offset: sheets.length === query.limit ? query.offset + query.limit : null,
    }
    return c.json(result)
  },
)
// @authorization owner - 認証済みの本人を所有者として評価シートを作る
export const POST = factory.createHandlers(
  zValidator("json", createReviewSheetSchema),
  async (c) => {
    const { session, context } = await requireReviewAccess(c, "review:write")
    const input = c.req.valid("json")
    const command = await reviewCommand(c, "create_sheet", input, input.id)
    const reviewSheetRepository = new ReviewSheetRepository(context)
    const cyclesRepository = new ReviewCycleRepository(context)
    const reviewAccessAdapter = new ReviewAccessAdapter(context)
    const createReviewSheet = new CreateReviewSheet(context, {
      reviewSheetRepository,
      cyclesRepository,
      reviewAccessAdapter,
    })
    const result = await createReviewSheet.execute({ ...input, command, session })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(reviewSheetResponse(result), 201)
  },
)

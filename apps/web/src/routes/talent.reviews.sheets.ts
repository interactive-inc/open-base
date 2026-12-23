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
import { reviewContext } from "@/api/http/talent/review-context"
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
    const context = reviewContext(c),
      query = c.req.valid("query")
    if (query.scope === "inbox") {
      const reviewInboxAdapter = new ReviewInboxAdapter(c)
      const inbox = await reviewInboxAdapter.list(
        context,
        query.limit,
        query.offset,
        query.cycle_id,
      )
      if (inbox instanceof ApplicationError) {
        throw toHttpException(inbox)
      }
      return c.json({
        data: inbox.data.map((entry) => ({
          ...reviewSheetResponse(entry.sheet),
          decision_target: entry.decision_target,
        })),
        limit: inbox.limit,
        offset: inbox.offset,
        next_offset: inbox.next_offset,
      })
    }
    const reviewAccessAdapter = new ReviewAccessAdapter(c)
    const access = await reviewAccessAdapter.prepare(
      context,
      query.scope === "all" ? "review:read:all" : "review:read",
    )
    if (access instanceof ApplicationError) {
      throw toHttpException(access)
    }
    const repository = new ReviewSheetRepository(c)
    const sheets = await repository.list(
      context.actor.accountId,
      query.cycle_id,
      query.scope === "all",
      query.limit,
      query.offset,
    )
    if (sheets instanceof ApplicationError) {
      throw toHttpException(sheets)
    }
    const changed = await repository.verify(access.guards)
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
    const context = reviewContext(c),
      input = c.req.valid("json"),
      command = await reviewCommand(c, "create_sheet", input, input.id)
    const reviewSheetRepository = new ReviewSheetRepository(c)
    const cyclesRepository = new ReviewCycleRepository(c)
    const reviewAccessAdapter = new ReviewAccessAdapter(c)
    const createReviewSheet = new CreateReviewSheet(c, {
      reviewSheetRepository,
      cyclesRepository,
      reviewAccessAdapter,
    })
    const result = await createReviewSheet.execute({ ...input, command, session: context })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(reviewSheetResponse(result), 201)
  },
)

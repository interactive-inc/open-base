import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import {
  reviewContext,
  reviewResult,
  sheetParams,
  reviewPaginationSchema,
} from "@/lib/review/http/review-runtime"

// @authorization service - 評価を現在閲覧できる主体だけに変更不能な履歴を開示する
export const GET = factory.createHandlers(
  zValidator("param", sheetParams),
  zValidator("query", reviewPaginationSchema),
  async (c) => {
    const context = reviewContext(c),
      repository = new ReviewSheetRepository(c),
      { sheet: id } = c.req.valid("param"),
      query = c.req.valid("query")
    const result = await reviewResult(async () => {
      const sheet = await repository.find(id)
      if (sheet === null) throw new HTTPException(404, { message: "sheet_not_found" })
      const reviewAccessAdapter = new ReviewAccessAdapter(c)
      const access = await reviewAccessAdapter.read(context, sheet)
      const data = await repository.history(id, query.limit, query.offset)
      await repository.verify([...access.guards, repository.guard(id, sheet.revision)])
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

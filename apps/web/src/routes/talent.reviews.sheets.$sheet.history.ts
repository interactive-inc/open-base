import { toHttpException } from "@/lib/to-http-exception"
import { omitKeys } from "@open-base/core/lib/utils"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { reviewSheetResponse } from "@/api/http/talent/review-sheet-response"
import { reviewContext } from "@/api/http/talent/review-context"
import { reviewPaginationSchema } from "@/api/http/talent/review-page-query"
import { z } from "zod"

const sheetParams = z.strictObject({ sheet: z.uuid().lowercase() })

// @authorization service - 評価を現在閲覧できる主体だけに変更不能な履歴を開示する
export const GET = factory.createHandlers(
  zValidator("param", sheetParams),
  zValidator("query", reviewPaginationSchema),
  async (c) => {
    const context = reviewContext(c),
      repository = new ReviewSheetRepository(c),
      { sheet: id } = c.req.valid("param"),
      query = c.req.valid("query")
    const sheet = await repository.find(id)
    if (sheet instanceof ApplicationError) {
      throw toHttpException(sheet)
    }
    if (sheet === null) {
      throw new HTTPException(404, { message: "sheet_not_found" })
    }
    const reviewAccessAdapter = new ReviewAccessAdapter(c)
    const access = await reviewAccessAdapter.read(context, sheet)
    if (access instanceof ApplicationError) {
      throw toHttpException(access)
    }
    const revisions = await repository.history(id, query.limit, query.offset)
    if (revisions instanceof ApplicationError) {
      throw toHttpException(revisions)
    }
    const changed = await repository.verify([
      ...access.guards,
      repository.guard(id, sheet.revision),
    ])
    if (changed) {
      throw toHttpException(changed)
    }
    const result = {
      data: revisions.map((revision) => ({
        ...omitKeys(revision, ["sheet"]),
        snapshot: reviewSheetResponse(revision.sheet),
      })),
      limit: query.limit,
      offset: query.offset,
      next_offset: revisions.length === query.limit ? query.offset + query.limit : null,
    }
    return c.json(result)
  },
)

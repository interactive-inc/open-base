import { toHttpException } from "@/lib/to-http-exception"
import { omitKeys } from "@open-base/core/lib/utils"
import { ApplicationError } from "@open-base/core/lib/errors"
import { factory } from "@/api/http/factory"
import { zValidator } from "@hono/zod-validator"
import { HTTPException } from "hono/http-exception"
import { ReviewSheetRepository } from "@open-base/core/talent/review/infrastructure/repositories/review-sheet.repository"
import { ReviewAccessAdapter } from "@open-base/core/talent/review/infrastructure/adapters/review-access.adapter"
import { reviewSheetResponse } from "@/api/http/talent/review-sheet-response"
import { requireReviewAccess } from "@/api/http/talent/require-review-access"
import { reviewPaginationSchema } from "@/api/http/talent/review-page-query"
import { z } from "zod"

const sheetParams = z.strictObject({ sheet: z.uuid().lowercase() })

// @authorization service - 評価を現在閲覧できる主体だけに変更不能な履歴を開示する
export const GET = factory.createHandlers(
  zValidator("param", sheetParams),
  zValidator("query", reviewPaginationSchema),
  async (c) => {
    const { session, context } = await requireReviewAccess(c, "review:read")
    const repository = new ReviewSheetRepository(context)
    const { sheet: id } = c.req.valid("param")
    const query = c.req.valid("query")
    const sheet = await repository.find(id)
    if (sheet instanceof ApplicationError) {
      throw toHttpException(sheet)
    }
    if (sheet === null) {
      throw new HTTPException(404, { message: "sheet_not_found" })
    }
    const reviewAccessAdapter = new ReviewAccessAdapter(context)
    const guards = await reviewAccessAdapter.read(session, sheet)
    if (guards instanceof ApplicationError) {
      throw toHttpException(guards)
    }
    const revisions = await repository.history(id, query.limit, query.offset)
    if (revisions instanceof ApplicationError) {
      throw toHttpException(revisions)
    }
    const changed = await repository.verify([...guards, repository.guard(id, sheet.revision)])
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

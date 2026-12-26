import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsReferencedByFiles } from "@open-base/core/knowledge/file/interface/queries/is-referenced-by-files"
import { DeleteScreening } from "@open-base/core/external/screening/application/delete-screening"
import { ScreeningRepository } from "@open-base/core/external/screening/infrastructure/repositories/screening.repository"

const params = z.strictObject({ screening: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と確認の変更権限と参照権限を検査し、結果を一度も付けていない依頼だけを、読んだ最新の版で全ての版ごと消す。ファイルが付いた依頼は断り、版を削除と同じバッチで照合し、消したことを識別子と版だけで監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("screening:write", "screening:read")
    const context = withRevisionAccess(c, actor)
    const screeningRepository = new ScreeningRepository(context)
    const deleteScreening = new DeleteScreening(context, { screeningRepository })
    const id = c.req.valid("param").screening
    const result = await deleteScreening.execute({
      id,
      ...c.req.valid("query"),
      isReferenced: await new IsReferencedByFiles(context).execute({ type: "screening", id }),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { hiddenProjectIds } from "@/api/http/knowledge/hidden-project-ids"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { readVisibleFileLinkTypes } from "@/api/http/knowledge/read-visible-file-link-types"
import { requireFileLinkAccess } from "@/api/http/knowledge/require-file-link-access"
import { DeleteFile } from "@open-base/core/knowledge/file/application/delete-file"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"

const params = z.strictObject({ file: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と、付いた記録の全てを直す権限を検査し、読んだ最新の版でファイルを全ての版と付け先ごと消す。読めないファイルは無いファイルと同じに断り、版と付け先の種類を削除と同じバッチで照合して、消したことを識別子と版だけで監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const id = c.req.valid("param").file
    const types = await readVisibleFileLinkTypes(c, id)
    const actor = await requireFileLinkAccess(c, "write", types.all)
    const context = withRevisionAccess(c, actor)
    const fileRepository = new FileRepository(context)
    const deleteFile = new DeleteFile(context, { fileRepository })
    const result = await deleteFile.execute({
      id,
      ...c.req.valid("query"),
      writableTypes: types.all,
      hiddenProjectIds,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

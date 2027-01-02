import { FileAccessAdapter } from "@open-base/core/knowledge/file/infrastructure/adapters/file-access.adapter"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { hiddenProjectIds } from "@/api/http/knowledge/hidden-project-ids"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { areFileLinksKnown } from "@/api/http/knowledge/are-file-links-known"
import { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import { readVisibleFileLinkTypes } from "@/api/http/knowledge/read-visible-file-link-types"
import { requireFileLinkAccess } from "@/api/http/knowledge/require-file-link-access"
import { LinkFile } from "@open-base/core/knowledge/file/application/link-file"
import { UnlinkFile } from "@open-base/core/knowledge/file/application/unlink-file"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"

const params = z.strictObject({
  file: z.uuid().lowercase(),
  type: fileLinkSchema.shape.type,
  record: fileLinkSchema.shape.id,
})

// @authorization permission - 在籍と、付ける記録を直す権限と、ファイルが付いた記録のどれか一つを読む権限を検査する。読めないファイルは無いファイルと同じに断り、付けたことを監査に残す
export const PUT = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const link = { type: c.req.valid("param").type, id: c.req.valid("param").record }
  const actor = await requireFileLinkAccess(c, "write", [link.type])
  const types = await readVisibleFileLinkTypes(c, c.req.valid("param").file, actor)
  const context = withRevisionAccess(c, {
    ...actor,
    guards: [
      ...actor.guards,
      new FileAccessAdapter(withRevisionAccess(c, actor)).writeGuard(
        c.req.valid("param").file,
        types.writable,
        hiddenProjectIds,
        types.visible,
      ),
    ],
  })
  const fileRepository = new FileRepository(context)
  const linkFile = new LinkFile(context, { fileRepository })
  const result = await linkFile.execute({
    ...link,
    file_id: c.req.valid("param").file,
    hiddenProjectIds,
    isRecordKnown: await areFileLinksKnown(context, [link]),
  })
  if (result instanceof ApplicationError) {
    throw toHttpException(result)
  }
  return c.json(result)
})

// @authorization permission - 在籍と、外す記録を直す権限と、ファイルが付いた記録のどれか一つを読む権限を検査する。読めないファイルは無いファイルと同じに断り、最後の付け先は外さず、外したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  async (c) => {
    const actor = await requireFileLinkAccess(c, "write", [c.req.valid("param").type])
    const types = await readVisibleFileLinkTypes(c, c.req.valid("param").file, actor)
    const context = withRevisionAccess(c, {
      ...actor,
      guards: [
        ...actor.guards,
        new FileAccessAdapter(withRevisionAccess(c, actor)).writeGuard(
          c.req.valid("param").file,
          types.writable,
          hiddenProjectIds,
          types.visible,
        ),
      ],
    })
    const fileRepository = new FileRepository(context)
    const unlinkFile = new UnlinkFile(context, { fileRepository })
    const result = await unlinkFile.execute({
      file_id: c.req.valid("param").file,
      type: c.req.valid("param").type,
      id: c.req.valid("param").record,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

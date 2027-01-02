import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { hiddenProjectIds } from "@/api/http/knowledge/hidden-project-ids"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { readVisibleFileLinkTypes } from "@/api/http/knowledge/read-visible-file-link-types"
import { requireFileLinkAccess } from "@/api/http/knowledge/require-file-link-access"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"
import { ReadFileAttachment } from "@open-base/core/knowledge/file/interface/queries/read-file-attachment"

const params = z.strictObject({
  file: z.uuid().lowercase(),
  revision: z.coerce.number().int().min(1).max(2147483647),
  attachmentId: z.uuid().lowercase(),
})

// @authorization permission - 在籍と、付いた記録のどれか一つを読む権限を検査し、読めないファイルは無いファイルと同じに断り、版の本体だけを、取り出しを監査に残してから返す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const types = await readVisibleFileLinkTypes(c, c.req.valid("param").file)
  const actor = await requireFileLinkAccess(c, "read", types.visible)
  const context = withRevisionAccess(c, actor)
  const readFileAttachment = new ReadFileAttachment(context)
  const read = await readFileAttachment.execute({
    fileId: c.req.valid("param").file,
    revision: c.req.valid("param").revision,
    attachmentId: c.req.valid("param").attachmentId,
    storage: c,
    hiddenProjectIds,
    visibleTypes: types.visible,
    range: c.req.header("range"),
  })
  if (read instanceof Error) {
    throw new SystemAttachmentReadError(read)
  }
  return toAttachmentResponse(c, read)
})

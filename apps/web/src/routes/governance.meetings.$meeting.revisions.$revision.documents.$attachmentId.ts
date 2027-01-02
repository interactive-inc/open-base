import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"
import { ReadMinutesDocument } from "@open-base/core/governance/resolution/interface/queries/read-minutes-document"

const params = z.strictObject({
  meeting: z.uuid().lowercase(),
  revision: z.coerce.number().int().min(1).max(2147483647),
  attachmentId: z.uuid().lowercase(),
})

// @authorization permission - 在籍と会議の参照権限を検査し、議事録の版が指す原本と署名の検証資料だけを、取り出しを監査に残してから返す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("resolution:read")
  const context = withRevisionAccess(c, actor)
  const readMinutesDocument = new ReadMinutesDocument(context)
  const read = await readMinutesDocument.execute({
    meetingId: c.req.valid("param").meeting,
    revision: c.req.valid("param").revision,
    attachmentId: c.req.valid("param").attachmentId,
    storage: c,
    range: c.req.header("range"),
  })
  if (read instanceof Error) {
    throw new SystemAttachmentReadError(read)
  }
  return toAttachmentResponse(c, read)
})

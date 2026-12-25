import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"
import { ReadSignatureDocument } from "@open-base/core/commerce/signature/interface/queries/read-signature-document"

const params = z.strictObject({
  signature: z.uuid().lowercase(),
  revision: z.coerce.number().int().min(1).max(2147483647),
  attachmentId: z.uuid().lowercase(),
})

// @authorization permission - 在籍と署名の記録の参照権限を検査し、版が指す書類だけを、取り出しを監査に残してから返す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("signature:read")
  const context = withRevisionAccess(c, actor)
  const readSignatureDocument = new ReadSignatureDocument(context)
  const read = await readSignatureDocument.execute({
    signatureId: c.req.valid("param").signature,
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

import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"
import { ReadRegulationDocument } from "@open-base/core/governance/regulation/interface/queries/read-regulation-document"

const params = z.strictObject({
  regulation: z.uuid().lowercase(),
  revision: z.coerce.number().int().min(1).max(2147483647),
  attachmentId: z.uuid().lowercase(),
})

// @authorization permission - 在籍と規程の参照か確認の権限を検査し、確認の権限だけの人には周知した確定の版に限り、版が指す原本だけを、取り出しを監査に残してから返す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const manages = c.var.session?.hasPermission("regulation:read") === true
  const actor = await c.var.requireEmployedActor(
    manages ? "regulation:read" : "regulation:acknowledge",
  )
  const context = withRevisionAccess(c, actor)
  const readRegulationDocument = new ReadRegulationDocument(context)
  const read = await readRegulationDocument.execute({
    regulationId: c.req.valid("param").regulation,
    revision: c.req.valid("param").revision,
    attachmentId: c.req.valid("param").attachmentId,
    readsEveryRevision: manages,
    storage: c,
    range: c.req.header("range"),
  })
  if (read instanceof Error) {
    throw new SystemAttachmentReadError(read)
  }
  return toAttachmentResponse(c, read)
})

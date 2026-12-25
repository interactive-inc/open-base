import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { SystemAttachmentReadError } from "@/api/http/system/errors"
import { toAttachmentResponse } from "@/api/http/system/to-attachment-response"
import { ReadJournalEntryEvidence } from "@open-base/core/accounting/journal/interface/queries/read-journal-entry-evidence"

const params = z.strictObject({
  entry: z.uuid().lowercase(),
  revision: z.coerce.number().int().min(1).max(2147483647),
  attachmentId: z.uuid().lowercase(),
})

// @authorization permission - 在籍と仕訳の参照権限を検査し、版が指す証憑だけを、取り出しを監査に残してから返す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("journal:read")
  const context = withRevisionAccess(c, actor)
  const readJournalEntryEvidence = new ReadJournalEntryEvidence(context)
  const read = await readJournalEntryEvidence.execute({
    entryId: c.req.valid("param").entry,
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

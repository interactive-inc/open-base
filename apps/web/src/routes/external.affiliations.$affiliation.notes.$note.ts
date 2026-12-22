import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteAffiliationNote } from "@open-base/core/external/affiliation/application/delete-affiliation-note"
import { AffiliationNoteRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"

const params = z.strictObject({ affiliation: z.uuid().lowercase(), note: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と所属の参照、メモの参照と変更の権限を検査し、その所属のメモだけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、本文を入れずに消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "affiliation:note:write",
      "affiliation:read",
      "person:read",
      "organization:read",
      "affiliation:note:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { affiliation, note } = c.req.valid("param")
    const notesRepository = new AffiliationNoteRepository(context)
    const deleteAffiliationNote = new DeleteAffiliationNote(context, {
      notesRepository,
    })
    const result = await deleteAffiliationNote.execute({
      id: note,
      ...c.req.valid("query"),
      affiliationId: affiliation,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

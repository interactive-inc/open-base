import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeletePersonNote } from "@open-base/core/external/person/application/delete-person-note"
import { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"

const params = z.strictObject({ person: z.uuid().lowercase(), note: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の人物の参照、メモの参照と変更の権限を検査し、その人物のメモだけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、本文を入れずに消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "person:note:write",
      "person:read",
      "person:note:read",
    )
    const context = withRevisionAccess(c, actor)
    const { person, note } = c.req.valid("param")
    const notesRepository = new PersonNoteRepository(context)
    const deletePersonNote = new DeletePersonNote(context, {
      notesRepository,
    })
    const result = await deletePersonNote.execute({
      id: note,
      ...c.req.valid("query"),
      personId: person,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { personFailure, preparePersonActor } from "@/api/http/prepare-person-actor"
import { deletePersonNote } from "@open-base/core/external/person/application/delete-person-note"
import { PersonNoteRepository } from "@open-base/core/external/person/infrastructure/repositories/person-note.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await preparePersonActor(c, "person:note:write")
    const { person, note } = c.req.valid("param")
    const result = await deletePersonNote(
      { notes: new PersonNoteRepository(actor) },
      { id: note, ...c.req.valid("query") },
      person,
    )
    if (typeof result === "string") personFailure(result)
    return c.json(result)
  },
)

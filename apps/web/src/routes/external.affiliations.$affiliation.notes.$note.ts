import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { affiliationFailure, prepareAffiliationActor } from "@/api/http/prepare-affiliation-actor"
import { deleteAffiliationNote } from "@open-base/core/external/affiliation/application/delete-affiliation-note"
import { AffiliationNoteRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await prepareAffiliationActor(c, "affiliation:note:write")
    const { affiliation, note } = c.req.valid("param")
    const result = await deleteAffiliationNote(
      { notes: new AffiliationNoteRepository(actor) },
      { id: note, ...c.req.valid("query") },
      affiliation,
    )
    if (typeof result === "string") affiliationFailure(result)
    return c.json(result)
  },
)

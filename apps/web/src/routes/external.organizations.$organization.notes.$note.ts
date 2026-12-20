import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  organizationFailure,
  prepareOrganizationActor,
} from "@/api/http/prepare-organization-actor"
import { deleteOrganizationNote } from "@open-base/core/external/organization/application/delete-organization-note"
import { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ organization: z.uuid().lowercase(), note: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と社外の組織の参照、メモの参照と変更の権限を検査し、その組織のメモだけを読んだ最新の版で全ての版ごと消す。版を削除と同じバッチで照合し、本文を入れずに消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await prepareOrganizationActor(c, "organization:note:write")
    const { organization, note } = c.req.valid("param")
    const result = await deleteOrganizationNote(
      { notes: new OrganizationNoteRepository(actor) },
      { id: note, ...c.req.valid("query") },
      organization,
    )
    if (typeof result === "string") organizationFailure(result)
    return c.json(result)
  },
)

import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { DeleteOrganizationNote } from "@open-base/core/external/organization/application/delete-organization-note"
import { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"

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
    const actor = await c.var.requireEmployedActor(
      "organization:note:write",
      "organization:read",
      "organization:note:read",
    )
    c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const { organization, note } = c.req.valid("param")
    const notesRepository = new OrganizationNoteRepository(context)
    const deleteOrganizationNote = new DeleteOrganizationNote(context, {
      notesRepository,
    })
    const result = await deleteOrganizationNote.execute({
      id: note,
      ...c.req.valid("query"),
      organizationId: organization,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { ContactReferences } from "@/api/http/external/contact-references"
import { DeleteContact } from "@open-base/core/external/contact/application/delete-contact"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"

const params = z.strictObject({ contact: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と連絡先の変更、人物、組織、所属の参照権限を検査し、読んだ最新の版で連絡先を全ての版ごと消す。宣伝のメールの同意か拒否を記録した連絡先と、請求書か問い合わせが指す連絡先は断り、版と参照を削除と同じバッチで照合して、アドレスや番号を入れずに消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor(
      "contact:write",
      "contact:read",
      "person:read",
      "organization:read",
      "affiliation:read",
    )
    const context = withRevisionAccess(c, actor)
    const references = new ContactReferences(context)
    const contactsRepository = new ContactRepository(context)
    const deleteContact = new DeleteContact(context, {
      contactsRepository,
      ...references.deletion,
    })
    const result = await deleteContact.execute({
      id: c.req.valid("param").contact,
      ...c.req.valid("query"),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

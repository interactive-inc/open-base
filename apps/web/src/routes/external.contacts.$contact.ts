import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsContactReferenced } from "@open-base/core/accounting/invoice/interface/queries/is-contact-referenced"
import { IsContactReferencedBySignatures } from "@open-base/core/commerce/signature/interface/queries/is-contact-referenced-by-signatures"
import { IsExternalReferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/is-external-referenced-by-inquiries"
import { DeleteContact } from "@open-base/core/external/contact/application/delete-contact"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"

const params = z.strictObject({ contact: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と連絡先の変更、人物、組織、所属の参照権限を検査し、読んだ最新の版で連絡先を全ての版ごと消す。宣伝のメールの同意か拒否、電話かFAXを断られた記録を持つ連絡先と、請求書か問い合わせか署名の記録が指す連絡先は断り、版を削除と同じバッチで照合して、アドレスや番号を入れずに消したことを監査に残す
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
    const contactsRepository = new ContactRepository(context)
    const deleteContact = new DeleteContact(context, { contactsRepository })
    const { contact } = c.req.valid("param")
    const isReferenced =
      (await new IsContactReferenced(context).execute({ contactId: contact })) ||
      (await new IsContactReferencedBySignatures(context).execute({ contactId: contact })) ||
      (await new IsExternalReferencedByInquiries(context).execute({ type: "contact", id: contact }))
    const result = await deleteContact.execute({
      id: contact,
      ...c.req.valid("query"),
      isReferenced,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { InquiryReferences } from "@/api/http/support/inquiry-references"
import { InquiryDisclosureAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-disclosure.adapter"

const querySchema = z.strictObject({
  person_id: z.uuid().lowercase(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(inquiryFieldsRules.MAX_INQUIRY_DISCLOSURE)
    .default(inquiryFieldsRules.MAX_INQUIRY_DISCLOSURE),
})

// @authorization permission - 在籍と問い合わせの参照と開示の権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ件数だけを返し、書き出した問い合わせの識別子と版を返す前に監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inquiry:disclose", "inquiry:read")
    const references = new InquiryReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const inquiryDisclosureAdapter = new InquiryDisclosureAdapter(context)
    const result = await inquiryDisclosureAdapter.export(
      c.req.valid("query"),
      references.canReadEscalated,
    )
    return c.json(result)
  },
)

import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareInquiryActor } from "@/api/http/prepare-inquiry-actor"
import { MAX_INQUIRY_DISCLOSURE } from "@open-base/core/support/inquiry/domain/inquiry-command"
import { InquiryDisclosureAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-disclosure.adapter"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  person_id: z.uuid().lowercase(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(MAX_INQUIRY_DISCLOSURE).default(MAX_INQUIRY_DISCLOSURE),
})

// @authorization permission - 在籍と問い合わせの参照と開示の権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ件数だけを返し、書き出した問い合わせの識別子と版を返す前に監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareInquiryActor(c, "inquiry:disclose")
    return c.json(
      await new InquiryDisclosureAdapter(actor).export(
        c.req.valid("query"),
        actor.canReadEscalated,
      ),
    )
  },
)

import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { inquiryFailure, prepareInquiryActor } from "@/api/http/prepare-inquiry-actor"
import { inquiryErasureCommandSchema } from "@open-base/core/support/inquiry/domain/inquiry-command"
import { eraseInquiry } from "@open-base/core/support/inquiry/application/erase-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ inquiry: z.uuid().lowercase() })

// @authorization permission - 在籍と問い合わせの参照と消去の権限を検査し、保存期間を過ぎた終了した問い合わせか個人番号の紛れ込みに限り、消した区分、人、日時を残して監査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", inquiryErasureCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.inquiry_id !== c.req.valid("param").inquiry)
      throw new HTTPException(400, { message: "inquiry_mismatch" })
    const actor = await prepareInquiryActor(c, "inquiry:erase")
    const result = await eraseInquiry(
      { inquiries: new InquiryRepository(actor), erasures: new InquiryErasureRepository(actor) },
      command,
      key.data,
      actor.erasure(),
    )
    if (typeof result === "string") inquiryFailure(result)
    return c.json(result)
  },
)

import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { inquiryFailure, prepareInquiryActor } from "@/api/http/prepare-inquiry-actor"
import { inquiryHarassmentCommandSchema } from "@open-base/core/support/inquiry/domain/inquiry-command"
import { isInquiryVisible } from "@open-base/core/support/inquiry/domain/policies/is-inquiry-visible.policy"
import { saveInquiryHarassment } from "@open-base/core/support/inquiry/application/save-inquiry-harassment"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryHarassmentRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-harassment.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ inquiry: z.uuid().lowercase() })
const querySchema = z.strictObject({
  history: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と問い合わせの参照権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ無いものとし、読んだ事案の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareInquiryActor(c, "inquiry:read")
    const { inquiry } = c.req.valid("param")
    const query = c.req.valid("query")
    const state = await new InquiryRepository(actor).readState(inquiry)
    if (!isInquiryVisible(state, actor.canReadEscalated))
      throw new HTTPException(404, { message: "inquiry_not_found" })
    const data = await new InquiryHarassmentRepository(actor).list(inquiry, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と問い合わせの参照とカスタマーハラスメントの権限を検査し、申し出た従業員をCompanyの名簿で、引き上げ先を設定とSystemのロールで確かめ、引き上げは高の統制で記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", inquiryHarassmentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.inquiry_id !== c.req.valid("param").inquiry)
      throw new HTTPException(400, { message: "inquiry_mismatch" })
    const actor = await prepareInquiryActor(c, "inquiry:harassment")
    const result = await saveInquiryHarassment(
      {
        inquiries: new InquiryRepository(actor),
        harassment: new InquiryHarassmentRepository(actor),
      },
      command,
      key.data,
      actor.harassment,
    )
    if (typeof result === "string") inquiryFailure(result)
    return c.json(result)
  },
)

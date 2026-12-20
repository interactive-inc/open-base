import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { inquiryFailure, prepareInquiryActor } from "@/api/http/prepare-inquiry-actor"
import {
  inquiryCommandSchema,
  INQUIRY_STATUSES,
} from "@open-base/core/support/inquiry/domain/inquiry-command"
import { saveInquiry } from "@open-base/core/support/inquiry/application/save-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

const factory = createFactory<HonoEnv>()
const uuid = z.uuid().lowercase().optional()
const querySchema = catalogQuerySchema.safeExtend({
  person_id: uuid,
  organization_id: uuid,
  counterparty_id: uuid,
  employee_id: uuid,
  assignee_id: uuid,
  status: z.enum(INQUIRY_STATUSES).optional(),
})

// @authorization permission - 在籍と問い合わせの参照権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ返さず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareInquiryActor(c, "inquiry:read")
    const query = c.req.valid("query")
    const data = await new InquiryRepository(actor).list(query, actor.canReadEscalated)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と問い合わせの参照と変更の権限を検査し、相手を各所有者の公開操作で、担当者をSystemの主体で確かめ、状態の遷移と個人番号を拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", inquiryCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareInquiryActor(c, "inquiry:write")
    const result = await saveInquiry(
      { inquiries: new InquiryRepository(actor) },
      command,
      key.data,
      actor.inquiry,
    )
    if (typeof result === "string") inquiryFailure(result)
    return c.json(result)
  },
)

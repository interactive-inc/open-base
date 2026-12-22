import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { InquiryReferences } from "@/api/http/support/inquiry-references"
import { RecordInquiry } from "@open-base/core/support/inquiry/application/record-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

const uuid = z.uuid().lowercase().optional()
const querySchema = catalogQuerySchema.safeExtend({
  person_id: uuid,
  organization_id: uuid,
  counterparty_id: uuid,
  employee_id: uuid,
  assignee_id: uuid,
  status: z.enum(inquiryFieldsRules.INQUIRY_STATUSES).optional(),
})

// @authorization permission - 在籍と問い合わせの参照権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ返さず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inquiry:read")
    const references = new InquiryReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const inquiryRepository = new InquiryRepository(context)
    const data = await inquiryRepository.list(query, references.canReadEscalated)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と問い合わせの参照と変更の権限を検査し、相手を各所有者の公開操作で、担当者をSystemの主体で確かめ、状態の遷移と個人番号を拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", InquiryChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("inquiry:write", "inquiry:read")
    const references = new InquiryReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const inquiriesRepository = new InquiryRepository(context)
    const directory = new InquiryDirectoryAdapter(context)
    const recordInquiry = new RecordInquiry(context, {
      inquiriesRepository,
      directory,
      ...references.inquiry,
    })
    const result = await recordInquiry.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { InquiryErasureValue } from "@open-base/core/support/inquiry/domain/values/inquiry-erasure.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { parseInquiryRetentionDays } from "@/api/http/support/inquiry-retention-days"
import { EraseInquiry } from "@open-base/core/support/inquiry/application/erase-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"

const params = z.strictObject({ inquiry: z.uuid().lowercase() })

// @authorization permission - 在籍と問い合わせの参照と消去の権限を検査し、保存期間を過ぎた終了した問い合わせか個人番号の紛れ込みに限り、消した区分、人、日時を残して監査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", InquiryErasureValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.inquiry_id !== c.req.valid("param").inquiry) {
      throw new HTTPException(400, { message: "inquiry_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("inquiry:erase", "inquiry:read")
    const context = withRevisionAccess(c, actor)
    const inquiriesRepository = new InquiryRepository(context)
    const erasuresRepository = new InquiryErasureRepository(context)
    const eraseInquiry = new EraseInquiry(context, {
      inquiriesRepository,
      erasuresRepository,
    })
    const result = await eraseInquiry.execute({
      ...command,
      key: key.data,
      canReadEscalated: actor.permissionKeys.has("inquiry:escalated:read"),
      today: c.var.businessDateOf(actor.now.toISOString()),
      // 未設定なら、先に businessDateOf が 503 で断る。
      timeZone: c.env.COMPANY_TIME_ZONE!,
      retentionDays: parseInquiryRetentionDays(c.env.INQUIRY_RETENTION_DAYS),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

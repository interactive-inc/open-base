import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { PrivacyNoticeValue } from "@open-base/core/compliance/privacy/domain/values/privacy-notice.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { RecordPrivacyNotice } from "@open-base/core/compliance/privacy/application/record-privacy-notice"
import { PrivacyNoticeRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-notice.repository"

// @authorization permission - 在籍と個人情報の請求の参照権限を検査し、公表事項の版を記録した人と時刻とともに返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("privacy:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const privacyNoticeRepository = new PrivacyNoticeRepository(context)
    const data = await privacyNoticeRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と個人情報の請求の参照と公表事項の変更の権限を検査し、版を足して前の版を残し、公表した日を今日より後にしない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", PrivacyNoticeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("privacy:notice:write", "privacy:read")
    const today = c.var.businessDateOf(actor.now.toISOString())
    const context = withRevisionAccess(c, actor)
    const noticesRepository = new PrivacyNoticeRepository(context)
    const recordPrivacyNotice = new RecordPrivacyNotice(context, {
      noticesRepository,
    })
    const result = await recordPrivacyNotice.execute({
      ...command,
      key: key.data,
      today: today,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

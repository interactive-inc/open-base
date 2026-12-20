import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { privacyFailure, preparePrivacyActor } from "@/api/http/prepare-privacy-actor"
import { privacyNoticeCommandSchema } from "@open-base/core/compliance/privacy/domain/privacy-command"
import { savePrivacyNotice } from "@open-base/core/compliance/privacy/application/save-privacy-notice"
import { PrivacyNoticeRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-notice.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と個人情報の請求の参照権限を検査し、公表事項の版を記録した人と時刻とともに返す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await preparePrivacyActor(c, "privacy:read")
    const query = c.req.valid("query")
    const data = await new PrivacyNoticeRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と個人情報の請求の参照と公表事項の変更の権限を検査し、版を足して前の版を残し、公表した日を今日より後にしない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", privacyNoticeCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await preparePrivacyActor(c, "privacy:notice:write")
    const result = await savePrivacyNotice(
      { notices: new PrivacyNoticeRepository(actor) },
      command,
      key.data,
      actor.today,
    )
    if (typeof result === "string") privacyFailure(result)
    return c.json(result)
  },
)

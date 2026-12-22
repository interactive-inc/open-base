import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import { InquiryEntryValue } from "@open-base/core/support/inquiry/domain/values/inquiry-entry.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { InquiryReferences } from "@/api/http/support/inquiry-references"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"
import { AppendInquiryEntry } from "@open-base/core/support/inquiry/application/append-inquiry-entry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryEntryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-entry.repository"

const isInquiryVisibleService = new IsInquiryVisibleService()

const params = z.strictObject({ inquiry: z.uuid().lowercase() })
const querySchema = z.strictObject({
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と問い合わせの参照権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ無いものとし、読んだ経過の識別子だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inquiry:read")
    const references = new InquiryReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const { inquiry } = c.req.valid("param")
    const query = c.req.valid("query")
    const inquiryRepository = new InquiryRepository(context)
    const state = await inquiryRepository.readState(inquiry)
    if (!isInquiryVisibleService.isInquiryVisible(state, references.canReadEscalated)) {
      throw new HTTPException(404, { message: "inquiry_not_found" })
    }
    const inquiryEntryRepository = new InquiryEntryRepository(context)
    const data = await inquiryEntryRepository.list(inquiry, query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と問い合わせの参照と変更の権限を検査し、終了した問い合わせへの追記、訂正の重なり、個人番号を拒否し、読んだ問い合わせの版を同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", InquiryEntryValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.inquiry_id !== c.req.valid("param").inquiry) {
      throw new HTTPException(400, { message: "inquiry_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("inquiry:write", "inquiry:read")
    const references = new InquiryReferences(c, actor)
    const context = withRevisionAccess(c, actor)
    const inquiriesRepository = new InquiryRepository(context)
    const entriesRepository = new InquiryEntryRepository(context)
    const appendInquiryEntry = new AppendInquiryEntry(context, {
      inquiriesRepository,
      entriesRepository,
    })
    const result = await appendInquiryEntry.execute({
      ...command,
      key: key.data,
      canReadEscalated: references.canReadEscalated,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

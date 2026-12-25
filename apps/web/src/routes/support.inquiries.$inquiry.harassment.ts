import { inquiryHarassmentInputSchema } from "@/api/http/support/inquiry-harassment-input"
import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { canRoleReadEscalatedInquiries } from "@/api/http/support/can-role-read-escalated-inquiries"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"
import { RecordInquiryHarassment } from "@open-base/core/support/inquiry/application/record-inquiry-harassment"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryHarassmentRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-harassment.repository"

const isInquiryVisibleService = new IsInquiryVisibleService()

const params = z.strictObject({ inquiry: z.uuid().lowercase() })
const querySchema = z.strictObject({
  history: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と問い合わせの参照権限を検査し、引き上げた事案は引き上げた事案の参照権限が無ければ無いものとし、読んだ事案の識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("inquiry:read")
    const context = withRevisionAccess(c, actor)
    const { inquiry } = c.req.valid("param")
    const query = c.req.valid("query")
    const inquiryRepository = new InquiryRepository(context)
    const state = await inquiryRepository.readState(inquiry)
    if (
      !isInquiryVisibleService.isInquiryVisible(
        state,
        actor.permissionKeys.has("inquiry:escalated:read"),
      )
    ) {
      throw new HTTPException(404, { message: "inquiry_not_found" })
    }
    const inquiryHarassmentRepository = new InquiryHarassmentRepository(context)
    const data = await inquiryHarassmentRepository.list(inquiry, query)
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
  zValidator("json", inquiryHarassmentInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.inquiry_id !== c.req.valid("param").inquiry) {
      throw new HTTPException(400, { message: "inquiry_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("inquiry:harassment", "inquiry:read")
    const context = withRevisionAccess(c, actor)
    const inquiriesRepository = new InquiryRepository(context)
    const harassmentRepository = new InquiryHarassmentRepository(context)
    const recordInquiryHarassment = new RecordInquiryHarassment(context, {
      inquiriesRepository,
      harassmentRepository,
    })
    const today = c.var.businessDateOf(actor.now.toISOString())
    const result = await recordInquiryHarassment.execute({
      ...command,
      key: key.data,
      canReadEscalated: actor.permissionKeys.has("inquiry:escalated:read"),
      today,
      escalationRole: c.env.INQUIRY_HARASSMENT_ROLE?.trim() || null,
      isKnownEmployee: await c.var.employees.exists(command.raised_by_employee_id, today),
      canRoleReadEscalated:
        command.escalated_to !== null &&
        (await canRoleReadEscalatedInquiries(context, command.escalated_to)),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

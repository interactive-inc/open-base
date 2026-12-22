import { AnnouncementNotificationAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-notification.adapter"
import { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"
import { RecordAnnouncement } from "@open-base/core/knowledge/announcement/application/record-announcement"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"

const querySchema = catalogQuerySchema.safeExtend({
  pending: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
})

// @authorization permission - 在籍と告知の参照権限を検査し、管理の権限が無ければ自分が対象者の掲載中の告知の最新版に限り、対象者の一覧と対象の指定を返さず、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("announcement:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const announcementRepository = new AnnouncementRepository(context)
    const data = await announcementRepository.list(query, {
      employeeId: actor.employeeId,
      manages: actor.permissionKeys.has("announcement:write"),
      today: c.var.businessDateOf(actor.now.toISOString()),
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と告知の管理権限を検査し、掲載するときは対象者を掲載した日の在籍と主務の組織で解決して版に固定し、通知を版の追記と同じバッチで送る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", AnnouncementChangeValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("announcement:write", "announcement:read")
    const context = withRevisionAccess(c, actor)
    const announcementRepository = new AnnouncementRepository(context)
    const today = c.var.businessDateOf(actor.now.toISOString())
    const notificationAdapter = new AnnouncementNotificationAdapter(context)
    const audienceAdapter = new AnnouncementAudienceAdapter(context)
    const acknowledgmentsRepository = new AnnouncementAcknowledgmentRepository(context)
    const recordAnnouncement = new RecordAnnouncement(context, {
      announcementRepository,
      acknowledgmentsRepository,
      today,
      audienceAdapter,
      at: actor.now,
      notificationAdapter,
    })
    const result = await recordAnnouncement.execute({ ...command, key: key.data })
    if (result === "employee_directory_unavailable")
      throw new HTTPException(503, { message: result })
    if (result === "announcement_notification_unavailable")
      throw new HTTPException(503, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)

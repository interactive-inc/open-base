import { AnnouncementNotificationAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-notification.adapter"
import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { reminderCommandSchema } from "@open-base/core/knowledge/announcement/interface/announcement-receipt"
import { RemindAnnouncement } from "@open-base/core/knowledge/announcement/application/remind-announcement"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"

// @authorization permission - 在籍と告知の管理権限を検査し、掲載中で確認が要る告知の最新の本文の版をまだ確認していない対象者にだけ、理由とともに通知を送って記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", z.strictObject({ announcement: z.uuid() })),
  zValidator("json", reminderCommandSchema),
  async (c) => {
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("announcement:write", "announcement:read")
    const context = withRevisionAccess(c, actor)
    const { announcement: id } = c.req.valid("param")
    const announcementsRepository = new AnnouncementRepository(context)
    const acknowledgmentsRepository = new AnnouncementAcknowledgmentRepository(context)
    const remindersRepository = new AnnouncementReminderRepository(context)
    const today = c.var.businessDateOf(actor.now.toISOString())
    const notificationAdapter = new AnnouncementNotificationAdapter(context)
    const remindAnnouncement = new RemindAnnouncement(context, {
      announcementsRepository,
      acknowledgmentsRepository,
      remindersRepository,
      today,
      at: actor.now,
      notificationAdapter,
    })
    const result = await remindAnnouncement.execute({
      id,
      ...c.req.valid("json"),
      key: key.data,
    })
    if (result === "announcement_not_found") throw new HTTPException(404, { message: result })
    if (result === "announcement_notification_unavailable")
      throw new HTTPException(503, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)

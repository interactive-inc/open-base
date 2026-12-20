import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareAnnouncementActor } from "@/api/http/prepare-announcement-actor"
import { reminderCommandSchema } from "@open-base/core/knowledge/announcement/domain/announcement-command"
import { remindAnnouncement } from "@open-base/core/knowledge/announcement/application/remind-announcement"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と告知の管理権限を検査し、掲載中で確認が要る告知の最新の本文の版をまだ確認していない対象者にだけ、理由とともに通知を送って記録する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", z.strictObject({ announcement: z.uuid() })),
  zValidator("json", reminderCommandSchema),
  async (c) => {
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareAnnouncementActor(c, "announcement:write")
    const { announcement: id } = c.req.valid("param")
    const result = await remindAnnouncement(
      {
        announcements: new AnnouncementRepository(actor),
        acknowledgments: new AnnouncementAcknowledgmentRepository(actor),
        reminders: new AnnouncementReminderRepository(actor),
      },
      id,
      c.req.valid("json"),
      key.data,
      actor.reminder,
    )
    if (result === "announcement_not_found") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)

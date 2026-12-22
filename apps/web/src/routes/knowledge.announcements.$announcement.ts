import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/verify-bearer"
import { DeleteAnnouncement } from "@open-base/core/knowledge/announcement/application/delete-announcement"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"

const params = z.strictObject({ announcement: z.uuid().lowercase() })
const query = z.strictObject({
  expected_revision: z.coerce.number().int().positive().max(2147483647),
})

// @authorization permission - 在籍と告知の管理権限を検査し、読んだ最新の版を前提に告知を全ての版ごと消す。確認と通知の記録も同じバッチで消し、消したことを監査に残す
export const DELETE = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("query", query),
  async (c) => {
    const actor = await c.var.requireEmployedActor("announcement:write", "announcement:read")
    const context = withRevisionAccess(c, actor)
    const { announcement: id } = c.req.valid("param")
    const { expected_revision } = c.req.valid("query")
    const announcementsRepository = new AnnouncementRepository(context)
    const acknowledgmentsRepository = new AnnouncementAcknowledgmentRepository(context)
    const remindersRepository = new AnnouncementReminderRepository(context)
    const deleteAnnouncement = new DeleteAnnouncement(context, {
      announcementsRepository,
      acknowledgmentsRepository,
      remindersRepository,
    })
    const result = await deleteAnnouncement.execute({ id, expected_revision })
    if (result === "announcement_not_found") throw new HTTPException(404, { message: result })
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)

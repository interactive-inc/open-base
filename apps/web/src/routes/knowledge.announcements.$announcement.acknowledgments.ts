import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { acknowledgmentCommandSchema } from "@open-base/core/knowledge/announcement/interface/announcement-receipt"
import { AcknowledgeAnnouncement } from "@open-base/core/knowledge/announcement/application/acknowledge-announcement"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"

const params = z.strictObject({ announcement: z.uuid() })

// @authorization permission - 告知の管理権限を検査し、掲載した版の対象者ごとの確認と、未確認の人に知らせた記録を返し、読んだ版を監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("announcement:write", "announcement:read")
  const context = withRevisionAccess(c, actor)
  const { announcement: id } = c.req.valid("param")
  const announcementRepository = new AnnouncementRepository(context)
  const latest = await announcementRepository.latest(id)
  if (!latest) throw new HTTPException(404, { message: "announcement_not_found" })
  const { snapshot, revision } = latest
  const announcementAcknowledgmentRepository = new AnnouncementAcknowledgmentRepository(context)
  const acknowledgments = await announcementAcknowledgmentRepository.list(id)
  const announcementReminderRepository = new AnnouncementReminderRepository(context)
  const reminders = await announcementReminderRepository.list(id)
  await actor.disclose("announcement_acknowledgment", [{ id, revision }])
  const recipients = (snapshot.recipients ?? []).map((recipient) => {
    const own = acknowledgments.filter((item) => item.employee_id === recipient.employee_id)
    return {
      ...recipient,
      acknowledged_at:
        own.find((item) => item.revision === snapshot.content_revision)?.acknowledged_at ?? null,
      acknowledgments: own.map(({ revision, acknowledged_at }) => ({ revision, acknowledged_at })),
    }
  })
  const acknowledged = recipients.filter((recipient) => recipient.acknowledged_at !== null)
  return c.json({
    id,
    revision,
    status: snapshot.status,
    requires_acknowledgment: snapshot.requires_acknowledgment,
    content_revision: snapshot.content_revision,
    published_on: snapshot.published_on,
    ends_on: snapshot.ends_on,
    acknowledged_count: acknowledged.length,
    pending_count: recipients.length - acknowledged.length,
    recipients,
    reminders,
  })
})

// @authorization permission - 在籍と告知の確認の権限を検査し、自分が対象者の掲載中の告知の最新の本文の版だけを確認として記録し、対象者でなければ告知の有無も返さない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", acknowledgmentCommandSchema),
  async (c) => {
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await c.var.requireEmployedActor("announcement:acknowledge", "announcement:read")
    const context = withRevisionAccess(c, actor)
    const { announcement: id } = c.req.valid("param")
    const announcementsRepository = new AnnouncementRepository(context)
    const acknowledgmentsRepository = new AnnouncementAcknowledgmentRepository(context)
    const acknowledgeAnnouncement = new AcknowledgeAnnouncement(context, {
      announcementsRepository,
      acknowledgmentsRepository,
    })
    const result = await acknowledgeAnnouncement.execute({
      id,
      ...c.req.valid("json"),
      key: key.data,
      viewer: {
        employeeId: actor.employeeId,
        today: c.var.businessDateOf(actor.now.toISOString()),
      },
    })
    if (result instanceof ApplicationError) throw toHttpException(result)
    return c.json(result)
  },
)

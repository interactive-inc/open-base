import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IncidentNotificationAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-notification.adapter"
import { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { incidentCalendar } from "@/api/http/compliance/incident-calendar"
import { reportingInputRules } from "@open-base/core/compliance/incident/lib/reporting/reporting-input-rules"
import { RemindIncidentDeadline } from "@open-base/core/compliance/incident/application/remind-incident-deadline"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照と変更の権限を検査し、今日在籍してアカウントを持つ担当者に未了の期限だけをSystemの通知で知らせ、同じ期限と日の通知は一度だけにし、読んだ事故の版と知らせたことの監査を同じバッチに並べる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", z.strictObject({ deadline: z.enum(reportingInputRules.INCIDENT_DEADLINES) })),
  async (c) => {
    const actor = await c.var.requireEmployedActor("incident:write", "incident:read")
    const calendar = incidentCalendar(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const incidentsRepository = new IncidentRepository(context)
    const reportsRepository = new IncidentReportRepository(context)
    const directoryAdapter = new IncidentDirectoryAdapter(context)
    const notificationAdapter = new IncidentNotificationAdapter(context)
    const remindIncidentDeadline = new RemindIncidentDeadline(context, {
      incidentsRepository,
      notificationAdapter,
      now: actor.now,
      reportsRepository,
      directoryAdapter,
      today: calendar.today,
      dateOf: calendar.dateOf,
      gdprApplies: calendar.gdprApplies,
    })
    const result = await remindIncidentDeadline.execute({
      incidentId: c.req.valid("param").incident,
      deadline: c.req.valid("json").deadline,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

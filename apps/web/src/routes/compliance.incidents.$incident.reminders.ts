import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { incidentFailure, prepareIncidentActor } from "@/api/http/prepare-incident-actor"
import { incidentReminderCommandSchema } from "@open-base/core/compliance/incident/domain/incident-command"
import { remindIncidentDeadline } from "@open-base/core/compliance/incident/application/remind-incident-deadline"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照と変更の権限を検査し、今日在籍してアカウントを持つ担当者に未了の期限だけをSystemの通知で知らせ、同じ期限と日の通知は一度だけにし、読んだ事故の版と知らせたことの監査を同じバッチに並べる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", incidentReminderCommandSchema),
  async (c) => {
    const actor = await prepareIncidentActor(c, "incident:write")
    const result = await remindIncidentDeadline(
      {
        incidents: new IncidentRepository(actor),
        reports: new IncidentReportRepository(actor),
      },
      c.req.valid("param").incident,
      c.req.valid("json"),
      actor.reminder,
    )
    if (typeof result === "string") incidentFailure(result)
    return c.json(result)
  },
)

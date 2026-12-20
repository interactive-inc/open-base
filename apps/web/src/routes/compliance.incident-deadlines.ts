import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareIncidentActor } from "@/api/http/prepare-incident-actor"
import { listDueIncidentDeadlines } from "@open-base/core/compliance/incident/application/read-incident-deadlines"
import { addDays } from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z.strictObject({
  within_days: z.coerce.number().int().min(0).max(90).default(3),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と事故の参照権限を検査し、対応中の事故のうち今日から指定の日数までに最後の日が来る未了の期限を、報告の要否の判定にかかわらず返し、読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareIncidentActor(c, "incident:read")
    const { within_days, ...page } = c.req.valid("query")
    return c.json(
      await listDueIncidentDeadlines(
        {
          incidents: new IncidentRepository(actor),
          reports: new IncidentReportRepository(actor),
        },
        { ...page, until: addDays(actor.today, within_days) },
        actor.deadline,
      ),
    )
  },
)

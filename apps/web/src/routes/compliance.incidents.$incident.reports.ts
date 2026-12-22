import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { incidentCalendar } from "@/api/http/compliance/incident-calendar"
import { RecordIncidentReport } from "@open-base/core/compliance/incident/application/record-incident-report"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照と報告の記録の権限を検査し、人の本人だけが送った報告と通知を記録し、内容は添付の識別子とハッシュか本文のハッシュで指して何も送らず、読んだ事故の版を同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", IncidentReportChange.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.incident_id !== c.req.valid("param").incident) {
      throw new HTTPException(400, { message: "incident_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("incident:report", "incident:read")
    incidentCalendar(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const incidentsRepository = new IncidentRepository(context)
    const reportsRepository = new IncidentReportRepository(context)
    const recordIncidentReport = new RecordIncidentReport(context, {
      incidentsRepository,
      reportsRepository,
    })
    const result = await recordIncidentReport.execute({
      ...command,
      key: key.data,
      now: actor.now,
      decidedByHuman: c.var.resolveOperationPrincipal() === "human",
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)

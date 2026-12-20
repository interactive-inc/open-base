import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { incidentFailure, prepareIncidentActor } from "@/api/http/prepare-incident-actor"
import { incidentReportCommandSchema } from "@open-base/core/compliance/incident/domain/incident-command"
import { recordIncidentReport } from "@open-base/core/compliance/incident/application/record-incident-report"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照と報告の記録の権限を検査し、人の本人だけが送った報告と通知を記録し、内容は添付の識別子とハッシュか本文のハッシュで指して何も送らず、読んだ事故の版を同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", incidentReportCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.incident_id !== c.req.valid("param").incident)
      throw new HTTPException(400, { message: "incident_mismatch" })
    const actor = await prepareIncidentActor(c, "incident:report")
    const result = await recordIncidentReport(
      {
        incidents: new IncidentRepository(actor),
        reports: new IncidentReportRepository(actor),
      },
      command,
      key.data,
      { now: actor.now, decidedByHuman: actor.human },
    )
    if (typeof result === "string") incidentFailure(result)
    return c.json(result)
  },
)

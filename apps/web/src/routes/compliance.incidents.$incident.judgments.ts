import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { incidentCalendar } from "@/api/http/compliance/incident-calendar"
import { RecordIncidentJudgment } from "@open-base/core/compliance/incident/application/record-incident-judgment"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentJudgmentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-judgment.repository"

const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照と判定の権限を検査し、人の本人だけが報告の要否の判定を記録し、判定に使った事故の版を同じバッチで最新と確かめ、判定を変える版には理由を求めて前の版を残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", IncidentJudgmentChange.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    if (command.incident_id !== c.req.valid("param").incident) {
      throw new HTTPException(400, { message: "incident_mismatch" })
    }
    const actor = await c.var.requireEmployedActor("incident:judge", "incident:read")
    incidentCalendar(c, actor.now)
    const context = withRevisionAccess(c, actor)
    const incidentsRepository = new IncidentRepository(context)
    const judgmentsRepository = new IncidentJudgmentRepository(context)
    const recordIncidentJudgment = new RecordIncidentJudgment(context, {
      incidentsRepository,
      judgmentsRepository,
    })
    const result = await recordIncidentJudgment.execute({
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

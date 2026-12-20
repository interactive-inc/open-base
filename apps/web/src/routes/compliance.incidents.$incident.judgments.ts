import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { incidentFailure, prepareIncidentActor } from "@/api/http/prepare-incident-actor"
import { incidentJudgmentCommandSchema } from "@open-base/core/compliance/incident/domain/incident-command"
import { saveIncidentJudgment } from "@open-base/core/compliance/incident/application/save-incident-judgment"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentJudgmentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-judgment.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照と判定の権限を検査し、人の本人だけが報告の要否の判定を記録し、判定に使った事故の版を同じバッチで最新と確かめ、判定を変える版には理由を求めて前の版を残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("param", params),
  zValidator("json", incidentJudgmentCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    if (command.incident_id !== c.req.valid("param").incident)
      throw new HTTPException(400, { message: "incident_mismatch" })
    const actor = await prepareIncidentActor(c, "incident:judge")
    const result = await saveIncidentJudgment(
      {
        incidents: new IncidentRepository(actor),
        judgments: new IncidentJudgmentRepository(actor),
      },
      command,
      key.data,
      { now: actor.now, decidedByHuman: actor.human },
    )
    if (typeof result === "string") incidentFailure(result)
    return c.json(result)
  },
)

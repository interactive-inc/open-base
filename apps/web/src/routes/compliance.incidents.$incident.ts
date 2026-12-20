import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareIncidentActor } from "@/api/http/prepare-incident-actor"
import { computeIncidentDeadlines } from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentJudgmentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-judgment.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

const factory = createFactory<HonoEnv>()
const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照権限を検査し、事故が無ければ404を返し、事故の版の履歴、判定の版の履歴、報告と通知の記録、発見した日時から求めた期限と報告が要るかもしれない目印を返して、読んだ識別子と版をすべて監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await prepareIncidentActor(c, "incident:read")
  const { incident: id } = c.req.valid("param")
  const incidents = new IncidentRepository(actor)
  const state = await incidents.readState(id)
  if (!state) throw new HTTPException(404, { message: "incident_not_found" })
  const revisions = await incidents.history(id, { offset: 0, limit: 100 })
  const judgments = await new IncidentJudgmentRepository(actor).history(id)
  const reports = await new IncidentReportRepository(actor).listFor([id])
  return c.json({
    incident: revisions[0] ?? null,
    revisions,
    judgments,
    reports,
    deadlines: computeIncidentDeadlines({ incident: state.incident, reports, ...actor.deadline }),
  })
})

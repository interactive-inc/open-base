import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { incidentCalendar } from "@/api/http/compliance/incident-calendar"
import { IncidentDeadlinesValue } from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentJudgmentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-judgment.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"

const params = z.strictObject({ incident: z.uuid().lowercase() })

// @authorization permission - 在籍と事故の参照権限を検査し、事故が無ければ404を返し、事故の版の履歴、判定の版の履歴、報告と通知の記録、発見した日時から求めた期限と報告が要るかもしれない目印を返して、読んだ識別子と版をすべて監査に残す
export const GET = factory.createHandlers(verifyBearer, zValidator("param", params), async (c) => {
  const actor = await c.var.requireEmployedActor("incident:read")
  const calendar = incidentCalendar(c, actor.now)
  const context = withRevisionAccess(c, actor)
  const { incident: id } = c.req.valid("param")
  const incidents = new IncidentRepository(context)
  const state = await incidents.readState(id)
  if (!state) {
    throw new HTTPException(404, { message: "incident_not_found" })
  }
  const revisions = await incidents.history(id, { offset: 0, limit: 100 })
  const incidentJudgmentRepository = new IncidentJudgmentRepository(context)
  const judgments = await incidentJudgmentRepository.history(id)
  const incidentReportRepository = new IncidentReportRepository(context)
  const found = await incidentReportRepository.listFor([id])
  const deadlines = new IncidentDeadlinesValue({
    incident: state.incident,
    reports: found.reports,
    ...calendar,
  })
  return c.json({
    incident: revisions[0] ?? null,
    revisions,
    judgments,
    reports: found.records,
    deadlines,
  })
})

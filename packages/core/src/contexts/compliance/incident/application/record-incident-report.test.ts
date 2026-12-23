import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { IncidentReportRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident-report.repository"
import type { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"
import { expect, test } from "vitest"
import { RecordIncidentReport } from "@open-base/core/compliance/incident/application/record-incident-report"
import { incidentsOf } from "@open-base/core/compliance/incident/test/application.test-support"
import type { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import {
  failureOf,
  incidentOf,
  now,
  reportOf,
  savedReportOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

const incident = incidentOf()

function fake(state: { existing?: IncidentReportChange; corrected?: IncidentReportChange } = {}) {
  const saved: { incidentId: string; incidentRevision: number }[] = []
  const context = {
    incidentsRepository: repositoryFake(IncidentRepository, incidentsOf(incident)),
    reportsRepository: repositoryFake(IncidentReportRepository, {
      load: async () => ({
        replay: null,
        existing: state.existing ? savedReportOf(state.existing) : null,
      }),
      readCorrected: async () => ({
        corrected: state.corrected && savedReportOf(state.corrected),
        alreadyCorrected: false,
      }),
      save: async (report: IncidentReportEntity, _key: string, incidentRevision: number) => {
        saved.push({ incidentId: report.incidentId, incidentRevision })
        return { id: report.id, revision: 1 }
      },
    }),
  }
  return { context, saved }
}

const human = { now, decidedByHuman: true }

test("送った記録は読んだ事故の版を付けて足す", async () => {
  const report = reportOf(incident.id)
  const { context, saved } = fake()
  expect(
    await new RecordIncidentReport(unitContext, context).execute({
      ...report,
      key: "key",
      ...human,
    }),
  ).toEqual({
    id: report.id,
    revision: 1,
  })
  expect(saved[0]).toMatchObject({ incidentId: incident.id, incidentRevision: 1 })
})

test("人の本人でなければ、同じ識別子の記録があれば足さない", async () => {
  const report = reportOf(incident.id)
  expect(
    failureOf(
      await new RecordIncidentReport(unitContext, fake().context).execute({
        ...report,
        key: "key",
        now,
        decidedByHuman: false,
      }),
    ),
  ).toEqual([ForbiddenError, "incident_human_decision_required"])
  expect(
    failureOf(
      await new RecordIncidentReport(unitContext, fake({ existing: report }).context).execute({
        ...report,
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([ConflictError, "incident_report_exists"])
})

test("訂正は同じ種類の元の記録を指す", async () => {
  const original = reportOf(incident.id)
  const correction = reportOf(incident.id, { corrects_id: original.id })
  expect(
    await new RecordIncidentReport(unitContext, fake({ corrected: original }).context).execute({
      ...correction,
      key: "key",
      ...human,
    }),
  ).toEqual({ id: correction.id, revision: 1 })
  expect(
    failureOf(
      await new RecordIncidentReport(unitContext, fake({ corrected: undefined }).context).execute({
        ...correction,
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([NotFoundError, "incident_correction_not_found"])
})

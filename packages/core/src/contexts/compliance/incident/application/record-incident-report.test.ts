import { expect, test } from "vitest"
import { recordIncidentReport } from "@open-base/core/compliance/incident/application/record-incident-report"
import {
  guardOf,
  incidentsOf,
} from "@open-base/core/compliance/incident/application/application.test-support"
import type { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import type { IncidentReportCommand } from "@open-base/core/compliance/incident/domain/incident-command"
import {
  incidentOf,
  now,
  reportOf,
} from "@open-base/core/compliance/incident/domain/incident.test-support"

const incident = incidentOf()

function fake(state: { existing?: IncidentReportCommand; corrected?: IncidentReportCommand } = {}) {
  const saved: Array<{ report: IncidentReportEntity; references: readonly D1PreparedStatement[] }> =
    []
  const context = {
    incidents: incidentsOf(incident),
    reports: {
      load: async () => ({ replay: null, existing: state.existing ?? null }),
      readCorrected: async () => ({ corrected: state.corrected, alreadyCorrected: false }),
      save: async (
        report: IncidentReportEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ report, references })
        return { id: report.snapshot.id, revision: 1 }
      },
    },
  }
  return { context, saved }
}

const human = { now, decidedByHuman: true }

test("送った記録は読んだ事故の版を同じバッチで確かめて足す", async () => {
  const report = reportOf(incident.id)
  const { context, saved } = fake()
  expect(await recordIncidentReport(context, report, "key", human)).toEqual({
    id: report.id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf(`${incident.id}:1`)])
})

test("人の本人でなければ、同じ識別子の記録があれば足さない", async () => {
  const report = reportOf(incident.id)
  expect(
    await recordIncidentReport(fake().context, report, "key", { now, decidedByHuman: false }),
  ).toBe("incident_human_decision_required")
  expect(await recordIncidentReport(fake({ existing: report }).context, report, "key", human)).toBe(
    "incident_report_exists",
  )
})

test("訂正は同じ種類の元の記録を指す", async () => {
  const original = reportOf(incident.id)
  const correction = reportOf(incident.id, { corrects_id: original.id })
  expect(
    await recordIncidentReport(fake({ corrected: original }).context, correction, "key", human),
  ).toEqual({ id: correction.id, revision: 1 })
  expect(
    await recordIncidentReport(fake({ corrected: undefined }).context, correction, "key", human),
  ).toBe("incident_correction_not_found")
})

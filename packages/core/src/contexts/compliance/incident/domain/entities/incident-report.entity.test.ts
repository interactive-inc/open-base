import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"
import { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import {
  discoveredAt,
  failureOf,
  now,
  reportOf,
  savedReportOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

type ChangeContext = Parameters<typeof IncidentReportEntity.append>[1]

const append = (input: ReturnType<typeof reportOf>, context: ChangeContext) =>
  IncidentReportEntity.append(new IncidentReportChange(input), context)

const incidentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const context = {
  now,
  decidedByHuman: true,
  status: "open" as const,
  discoveredAt,
  corrected: null,
  alreadyCorrected: false,
}

test("送った記録は人の本人が、対応中の事故に、発見から今までの日時で残す", () => {
  expect(append(reportOf(incidentId), context)).toBeInstanceOf(IncidentReportEntity)
  expect(failureOf(append(reportOf(incidentId), { ...context, decidedByHuman: false }))).toEqual([
    ForbiddenError,
    "incident_human_decision_required",
  ])
  expect(failureOf(append(reportOf(incidentId), { ...context, status: "closed" }))).toEqual([
    ConflictError,
    "incident_closed",
  ])
  expect(
    failureOf(append(reportOf(incidentId, { sent_at: "2027-04-11T00:00:00.000Z" }), context)),
  ).toEqual([ConflictError, "incident_report_sent_in_future"])
  expect(
    failureOf(append(reportOf(incidentId, { sent_at: "2027-04-09T00:00:00.000Z" }), context)),
  ).toEqual([ConflictError, "incident_report_sent_before_discovery"])
})

test("速報、確報、GDPRの通知は委員会か監督機関へ、本人への通知は本人へ、その他の相手には説明を求める", () => {
  const to = (kind: string, type: string, description: string | null = null) =>
    append(
      reportOf(incidentId, {
        kind: kind as never,
        recipient: { type: type as never, description },
      }),
      context,
    )
  expect(failureOf(to("final_report", "affected_people"))).toEqual([
    ConflictError,
    "incident_report_recipient_invalid",
  ])
  expect(failureOf(to("person_notice", "regulator"))).toEqual([
    ConflictError,
    "incident_report_recipient_invalid",
  ])
  expect(to("person_notice", "affected_people")).toBeInstanceOf(IncidentReportEntity)
  expect(failureOf(to("other", "other"))).toEqual([
    ConflictError,
    "incident_report_recipient_invalid",
  ])
  expect(to("other", "other", "Card issuer")).toBeInstanceOf(IncidentReportEntity)
})

test("内容は添付の識別子とハッシュか本文のハッシュだけで、本文は受け付けない", () => {
  const withText = { ...reportOf(incidentId), content: { type: "text", body: "Dear customer" } }
  expect(() => append(withText as never, context)).toThrow()
})

test("訂正は同じ種類の記録を一度だけ指す", () => {
  const original = reportOf(incidentId)
  const correction = reportOf(incidentId, { corrects_id: original.id })
  expect(append(correction, { ...context, corrected: savedReportOf(original) })).toBeInstanceOf(
    IncidentReportEntity,
  )
  expect(
    failureOf(
      append(correction, {
        ...context,
        corrected: savedReportOf({ ...original, kind: "final_report" }),
      }),
    ),
  ).toEqual([ConflictError, "incident_correction_kind_mismatch"])
  expect(
    failureOf(
      append(correction, {
        ...context,
        corrected: savedReportOf(original),
        alreadyCorrected: true,
      }),
    ),
  ).toEqual([ConflictError, "incident_already_corrected"])
})

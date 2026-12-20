import { expect, test } from "vitest"
import { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"
import {
  discoveredAt,
  judgmentOf,
  now,
} from "@open-base/core/compliance/incident/domain/incident.test-support"

const incidentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const context = {
  now,
  decidedByHuman: true,
  status: "open" as const,
  incidentRevision: 1,
  discoveredAt,
}

test("判定は人の本人が、対応中の事故の最新の版について記録する", () => {
  const judgment = judgmentOf(incidentId)
  expect(IncidentJudgmentEntity.change(null, judgment, context)).toBeInstanceOf(
    IncidentJudgmentEntity,
  )
  expect(IncidentJudgmentEntity.change(null, judgment, { ...context, decidedByHuman: false })).toBe(
    "incident_human_decision_required",
  )
  expect(IncidentJudgmentEntity.change(null, judgment, { ...context, status: "closed" })).toBe(
    "incident_closed",
  )
  expect(IncidentJudgmentEntity.change(null, judgment, { ...context, incidentRevision: 2 })).toBe(
    "incident_revision_stale",
  )
})

test("判定した日時は発見した日時から今までに限る", () => {
  expect(
    IncidentJudgmentEntity.change(
      null,
      judgmentOf(incidentId, { judged_at: "2027-04-11T00:00:00.000Z" }),
      context,
    ),
  ).toBe("incident_judged_in_future")
  expect(
    IncidentJudgmentEntity.change(
      null,
      judgmentOf(incidentId, { judged_at: "2027-04-10T00:00:00.000Z" }),
      context,
    ),
  ).toBe("incident_judged_before_discovery")
})

test("判定を後から変える版は理由を求め、版は続き番号にする", () => {
  const first = judgmentOf(incidentId)
  const changed = judgmentOf(incidentId, { expected_revision: 1, result: "reportable" })
  expect(IncidentJudgmentEntity.change(first, changed, context)).toBe(
    "incident_judgment_reason_required",
  )
  expect(
    IncidentJudgmentEntity.change(
      first,
      { ...changed, reason: "A second recipient found" },
      context,
    ),
  ).toBeInstanceOf(IncidentJudgmentEntity)
  expect(IncidentJudgmentEntity.change(null, changed, context)).toBe(
    "incident_judgment_revision_conflict",
  )
})

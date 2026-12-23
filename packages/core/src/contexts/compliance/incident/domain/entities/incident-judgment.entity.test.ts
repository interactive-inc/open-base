import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"
import {
  discoveredAt,
  failureOf,
  judgmentOf,
  now,
  savedJudgmentOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

type Fields = ReturnType<typeof judgmentOf>
type ChangeContext = Parameters<typeof IncidentJudgmentEntity.open>[1]

/** 前の版があれば続きの版を、無ければ最初の版を作る。 */
function change(previous: Fields | null, input: Fields, context: ChangeContext) {
  const command = new IncidentJudgmentChange(input)
  return previous
    ? savedJudgmentOf(previous).change(command, context)
    : IncidentJudgmentEntity.open(command, context)
}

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
  expect(change(null, judgment, context)).toBeInstanceOf(IncidentJudgmentEntity)
  expect(failureOf(change(null, judgment, { ...context, decidedByHuman: false }))).toEqual([
    ForbiddenError,
    "incident_human_decision_required",
  ])
  expect(failureOf(change(null, judgment, { ...context, status: "closed" }))).toEqual([
    ConflictError,
    "incident_closed",
  ])
  expect(failureOf(change(null, judgment, { ...context, incidentRevision: 2 }))).toEqual([
    ConflictError,
    "incident_revision_stale",
  ])
})

test("判定した日時は発見した日時から今までに限る", () => {
  expect(
    failureOf(
      change(null, judgmentOf(incidentId, { judged_at: "2027-04-11T00:00:00.000Z" }), context),
    ),
  ).toEqual([ConflictError, "incident_judged_in_future"])
  expect(
    failureOf(
      change(null, judgmentOf(incidentId, { judged_at: "2027-04-10T00:00:00.000Z" }), context),
    ),
  ).toEqual([ConflictError, "incident_judged_before_discovery"])
})

test("判定を後から変える版は理由を求め、版は続き番号にする", () => {
  const first = judgmentOf(incidentId)
  const changed = judgmentOf(incidentId, { expected_revision: 1, result: "reportable" })
  expect(failureOf(change(first, changed, context))).toEqual([
    ConflictError,
    "incident_judgment_reason_required",
  ])
  expect(change(first, { ...changed, reason: "A second recipient found" }, context)).toBeInstanceOf(
    IncidentJudgmentEntity,
  )
  expect(failureOf(change(null, changed, context))).toEqual([
    ConflictError,
    "incident_judgment_revision_conflict",
  ])
})

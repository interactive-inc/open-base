import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { type ObjectiveMeasurementValue } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"
import { expect, test } from "vitest"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveIndicatorSnapshot } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"

const indicator: ObjectiveIndicatorSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  objective_id: crypto.randomUUID(),
  name: "Share of women in management",
  definition: "Women among section managers and above",
  unit: "%",
  method: "Headcount on the last day of the month",
  scale: 1,
  target: "30.0",
  action: "revise",
  reason: "Narrowed",
  status: "active",
}
const recorded: Readonly<ObjectiveMeasurementValue> = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  indicator_id: indicator.id,
  indicator_revision: 2,
  measured_on: "2027-04-30",
  value: "18.5",
  evidence: "Monthly headcount report",
  source: { kind: "manual" },
  action: "record",
  reason: "Monthly figure",
}
const context = { today: "2027-05-10", employeeId: crypto.randomUUID() }
const current = { indicator, latestRevision: 2 }

test("記録は指標の最新の版を指し、値を指標の桁数で書き、今日より後の時点を拒否する", () => {
  expect(ObjectiveMeasurementEntity.change(null, recorded, current, context)).toMatchObject({
    objectiveId: indicator.objective_id,
    recordedBy: context.employeeId,
    status: "recorded",
    value: "18.5",
  })
  expect(
    ObjectiveMeasurementEntity.change(null, recorded, { ...current, latestRevision: 3 }, context),
  ).toMatchObject({ constructor: ConflictError, code: "objective_indicator_revised" })
  expect(
    ObjectiveMeasurementEntity.change(
      null,
      recorded,
      { indicator: { ...indicator, status: "retired" }, latestRevision: 2 },
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "objective_indicator_unavailable" })
  expect(
    ObjectiveMeasurementEntity.change(null, { ...recorded, value: "18.50" }, current, context),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_measurement" })
  expect(
    ObjectiveMeasurementEntity.change(
      null,
      { ...recorded, measured_on: "2027-05-11" },
      current,
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_measurement" })
})

test("定義を改定した後も、訂正は記録した時点の指標の版のまま行い、記録した人を版ごとに残す", () => {
  const first = ObjectiveMeasurementEntity.change(null, recorded, current, context)
  if (first instanceof ApplicationError) {
    throw first
  }
  const corrector = { ...context, employeeId: crypto.randomUUID() }
  const revised = { indicator, latestRevision: 3 }
  const correct = {
    ...recorded,
    expected_revision: 1,
    action: "correct" as const,
    value: "19.0",
    source: {
      kind: "import" as const,
      origin: "Headcount export",
      retrieved_at: "2027-05-09T00:00:00Z",
    },
  }
  expect(
    ObjectiveMeasurementEntity.change(
      toObjectiveMeasurementRecord(first),
      correct,
      revised,
      corrector,
    ),
  ).toMatchObject({
    value: "19.0",
    indicatorRevision: 2,
    recordedBy: corrector.employeeId,
  })
  expect(
    ObjectiveMeasurementEntity.change(
      toObjectiveMeasurementRecord(first),
      { ...correct, indicator_revision: 3 },
      revised,
      corrector,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_measurement" })
})

test("取消は内容を変えず、取り消した実績値には版を足さない", () => {
  const first = ObjectiveMeasurementEntity.change(null, recorded, current, context)
  if (first instanceof ApplicationError) {
    throw first
  }
  const voiding = { ...recorded, expected_revision: 1, action: "void" as const, reason: "Mistake" }
  expect(
    ObjectiveMeasurementEntity.change(
      toObjectiveMeasurementRecord(first),
      { ...voiding, value: "1.0" },
      current,
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_measurement" })
  const voided = ObjectiveMeasurementEntity.change(
    toObjectiveMeasurementRecord(first),
    voiding,
    current,
    context,
  )
  if (voided instanceof ApplicationError) {
    throw voided
  }
  expect(voided.status).toBe("void")
  expect(
    ObjectiveMeasurementEntity.change(
      toObjectiveMeasurementRecord(voided),
      { ...voiding, expected_revision: 2, action: "correct" },
      current,
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "objective_measurement_void" })
})

function toObjectiveMeasurementRecord(value: ObjectiveMeasurementEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    indicator_id: value.indicatorId,
    indicator_revision: value.indicatorRevision,
    measured_on: value.measuredOn,
    value: value.value,
    evidence: value.evidence,
    source: value.source,
    action: value.action,
    objective_id: value.objectiveId,
    recorded_by: value.recordedBy,
    status: value.status,
    reason: value.reason,
  }
}

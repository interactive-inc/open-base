import { expect, test } from "vitest"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"
import type { ObjectiveIndicatorSnapshot } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import type { ObjectiveMeasurementCommand } from "@open-base/core/goal/objective/domain/objective-command"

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
const recorded: ObjectiveMeasurementCommand = {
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
    snapshot: {
      objective_id: indicator.objective_id,
      recorded_by: context.employeeId,
      status: "recorded",
      value: "18.5",
    },
  })
  expect(
    ObjectiveMeasurementEntity.change(null, recorded, { ...current, latestRevision: 3 }, context),
  ).toBe("objective_indicator_revised")
  expect(
    ObjectiveMeasurementEntity.change(
      null,
      recorded,
      { indicator: { ...indicator, status: "retired" }, latestRevision: 2 },
      context,
    ),
  ).toBe("objective_indicator_unavailable")
  expect(
    ObjectiveMeasurementEntity.change(null, { ...recorded, value: "18.50" }, current, context),
  ).toBe("invalid_objective_measurement")
  expect(
    ObjectiveMeasurementEntity.change(
      null,
      { ...recorded, measured_on: "2027-05-11" },
      current,
      context,
    ),
  ).toBe("invalid_objective_measurement")
})

test("定義を改定した後も、訂正は記録した時点の指標の版のまま行い、記録した人を版ごとに残す", () => {
  const first = ObjectiveMeasurementEntity.change(null, recorded, current, context)
  if (typeof first === "string") throw new Error(first)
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
    ObjectiveMeasurementEntity.change(first.snapshot, correct, revised, corrector),
  ).toMatchObject({
    snapshot: { value: "19.0", indicator_revision: 2, recorded_by: corrector.employeeId },
  })
  expect(
    ObjectiveMeasurementEntity.change(
      first.snapshot,
      { ...correct, indicator_revision: 3 },
      revised,
      corrector,
    ),
  ).toBe("invalid_objective_measurement")
})

test("取消は内容を変えず、取り消した実績値には版を足さない", () => {
  const first = ObjectiveMeasurementEntity.change(null, recorded, current, context)
  if (typeof first === "string") throw new Error(first)
  const voiding = { ...recorded, expected_revision: 1, action: "void" as const, reason: "Mistake" }
  expect(
    ObjectiveMeasurementEntity.change(
      first.snapshot,
      { ...voiding, value: "1.0" },
      current,
      context,
    ),
  ).toBe("invalid_objective_measurement")
  const voided = ObjectiveMeasurementEntity.change(first.snapshot, voiding, current, context)
  if (typeof voided === "string") throw new Error(voided)
  expect(voided.snapshot.status).toBe("void")
  expect(
    ObjectiveMeasurementEntity.change(
      voided.snapshot,
      { ...voiding, expected_revision: 2, action: "correct" },
      current,
      context,
    ),
  ).toBe("objective_measurement_void")
})

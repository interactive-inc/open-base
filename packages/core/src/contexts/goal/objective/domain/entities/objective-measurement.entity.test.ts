import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { ObjectiveMeasurementValue } from "@open-base/core/goal/objective/domain/values/objective-measurement.value"
import { expect, test } from "vitest"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"
import { ObjectiveMeasurementEntity } from "@open-base/core/goal/objective/domain/entities/objective-measurement.entity"

type Fields = ConstructorParameters<typeof ObjectiveMeasurementValue>[0]

const indicatorId = crypto.randomUUID()
const objectiveId = crypto.randomUUID()

const indicatorOf = (action: "revise" | "retire") =>
  new ObjectiveIndicatorEntity({
    version: new ObjectiveIndicatorValue({
      id: indicatorId,
      expected_revision: 1,
      objective_id: objectiveId,
      name: "Share of women in management",
      definition: "Women among section managers and above",
      unit: "%",
      method: "Headcount on the last day of the month",
      scale: 1,
      target: "30.0",
      action,
      reason: "Narrowed",
    }),
  })

const indicator = indicatorOf("revise")
const recorded: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  indicator_id: indicatorId,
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

const versionOf = (extra: Partial<Fields> = {}) =>
  new ObjectiveMeasurementValue({ ...recorded, ...extra })

function saved(result: ObjectiveMeasurementEntity | ApplicationError) {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

test("記録は指標の最新の版を指し、値を指標の桁数で書き、今日より後の時点を拒否する", () => {
  expect(ObjectiveMeasurementEntity.open(versionOf(), current, context)).toMatchObject({
    objectiveId,
    recordedBy: context.employeeId,
    status: "recorded",
    version: { value: "18.5" },
  })
  expect(
    ObjectiveMeasurementEntity.open(versionOf(), { ...current, latestRevision: 3 }, context),
  ).toMatchObject({ constructor: ConflictError, code: "objective_indicator_revised" })
  expect(
    ObjectiveMeasurementEntity.open(
      versionOf(),
      { indicator: indicatorOf("retire"), latestRevision: 2 },
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "objective_indicator_unavailable" })
  expect(
    ObjectiveMeasurementEntity.open(versionOf({ value: "18.50" }), current, context),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_measurement" })
  expect(
    ObjectiveMeasurementEntity.open(versionOf({ measured_on: "2027-05-11" }), current, context),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_measurement" })
})

test("定義を改定した後も、訂正は記録した時点の指標の版のまま行い、記録した人を版ごとに残す", () => {
  const first = saved(ObjectiveMeasurementEntity.open(versionOf(), current, context))
  const corrector = { ...context, employeeId: crypto.randomUUID() }
  const revised = { indicator, latestRevision: 3 }
  const correct = (extra: Partial<Fields> = {}) =>
    versionOf({
      expected_revision: 1,
      action: "correct",
      value: "19.0",
      source: {
        kind: "import",
        origin: "Headcount export",
        retrieved_at: "2027-05-09T00:00:00Z",
      },
      ...extra,
    })
  expect(first.change(correct(), revised, corrector)).toMatchObject({
    version: { value: "19.0", indicator_revision: 2 },
    recordedBy: corrector.employeeId,
  })
  expect(first.change(correct({ indicator_revision: 3 }), revised, corrector)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_objective_measurement",
  })
})

test("取消は内容を変えず、取り消した実績値には版を足さない", () => {
  const first = saved(ObjectiveMeasurementEntity.open(versionOf(), current, context))
  const voiding = (extra: Partial<Fields> = {}) =>
    versionOf({ expected_revision: 1, action: "void", reason: "Mistake", ...extra })
  expect(first.change(voiding({ value: "1.0" }), current, context)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_objective_measurement",
  })
  const voided = saved(first.change(voiding(), current, context))
  expect(voided.status).toBe("void")
  expect(
    voided.change(voiding({ expected_revision: 2, action: "correct" }), current, context),
  ).toMatchObject({ constructor: ConflictError, code: "objective_measurement_void" })
})

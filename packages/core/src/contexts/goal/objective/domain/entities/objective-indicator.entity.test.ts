import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { type ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { expect, test } from "vitest"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"

const defined: Readonly<ObjectiveIndicatorValue> = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  objective_id: crypto.randomUUID(),
  name: "Share of women in management",
  definition: "Women among section managers and above",
  unit: "%",
  method: "Headcount on the last day of the month",
  scale: 1,
  target: "30.0",
  action: "define",
  reason: "Action plan",
}

test("目標値は指標の桁数で書き、浮動小数点に変えない", () => {
  expect(ObjectiveIndicatorEntity.change(null, defined)).toMatchObject({
    target: "30.0",
    status: "active",
  })
  for (const target of ["30", "30.00", "3e1", "030.0", "-0.0", " 30.0"]) {
    expect(() => ObjectiveIndicatorEntity.change(null, { ...defined, target })).toThrow()
  }
  expect(
    ObjectiveIndicatorEntity.change(null, { ...defined, scale: 0, target: "-12" }),
  ).toMatchObject({ target: "-12" })
})

test("改定は測る目標を変えず、廃止は内容を変えずに最後の版になる", () => {
  const first = ObjectiveIndicatorEntity.change(null, defined)
  if (first instanceof ApplicationError) {
    throw first
  }
  const revise = {
    ...defined,
    expected_revision: 1,
    action: "revise" as const,
    scale: 2,
    target: "32.50",
  }
  expect(ObjectiveIndicatorEntity.change(toObjectiveIndicatorRecord(first), revise)).toMatchObject({
    scale: 2,
    target: "32.50",
  })
  expect(
    ObjectiveIndicatorEntity.change(toObjectiveIndicatorRecord(first), {
      ...revise,
      objective_id: crypto.randomUUID(),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_indicator_transition" })
  const retire = { ...defined, expected_revision: 1, action: "retire" as const }
  expect(
    ObjectiveIndicatorEntity.change(toObjectiveIndicatorRecord(first), {
      ...retire,
      target: "31.0",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_objective_indicator_transition" })
  const retired = ObjectiveIndicatorEntity.change(toObjectiveIndicatorRecord(first), retire)
  if (retired instanceof ApplicationError) {
    throw retired
  }
  expect(
    ObjectiveIndicatorEntity.change(toObjectiveIndicatorRecord(retired), {
      ...revise,
      expected_revision: 2,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "objective_indicator_retired" })
  expect(ObjectiveIndicatorEntity.change(toObjectiveIndicatorRecord(first), defined)).toMatchObject(
    { constructor: ConflictError, code: "objective_indicator_revision_conflict" },
  )
})

function toObjectiveIndicatorRecord(value: ObjectiveIndicatorEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    objective_id: value.objectiveId,
    name: value.name,
    definition: value.definition,
    unit: value.unit,
    method: value.method,
    scale: value.scale,
    target: value.target,
    action: value.action,
    status: value.status,
    reason: value.reason,
  }
}

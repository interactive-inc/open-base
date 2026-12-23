import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ObjectiveIndicatorValue } from "@open-base/core/goal/objective/domain/values/objective-indicator.value"
import { expect, test } from "vitest"
import { ObjectiveIndicatorEntity } from "@open-base/core/goal/objective/domain/entities/objective-indicator.entity"

type Fields = ConstructorParameters<typeof ObjectiveIndicatorValue>[0]

const defined: Fields = {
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

const versionOf = (extra: Partial<Fields> = {}) =>
  new ObjectiveIndicatorValue({ ...defined, ...extra })

function saved(result: ObjectiveIndicatorEntity | ApplicationError) {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

test("目標値は指標の桁数で書き、浮動小数点に変えない", () => {
  expect(ObjectiveIndicatorEntity.open(versionOf())).toMatchObject({
    version: { target: "30.0" },
    status: "active",
  })
  for (const target of ["30", "30.00", "3e1", "030.0", "-0.0", " 30.0"]) {
    expect(() => versionOf({ target })).toThrow()
  }
  expect(versionOf({ scale: 0, target: "-12" }).target).toBe("-12")
})

test("改定は測る目標を変えず、廃止は内容を変えずに最後の版になる", () => {
  const first = saved(ObjectiveIndicatorEntity.open(versionOf()))
  const revise = (extra: Partial<Fields> = {}) =>
    versionOf({ expected_revision: 1, action: "revise", scale: 2, target: "32.50", ...extra })
  expect(first.change(revise())).toMatchObject({ version: { scale: 2, target: "32.50" } })
  expect(first.change(revise({ objective_id: crypto.randomUUID() }))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_objective_indicator_transition",
  })
  const retire = (extra: Partial<Fields> = {}) =>
    versionOf({ expected_revision: 1, action: "retire", ...extra })
  expect(first.change(retire({ target: "31.0" }))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_objective_indicator_transition",
  })
  const retired = saved(first.change(retire()))
  expect(retired.change(revise({ expected_revision: 2 }))).toMatchObject({
    constructor: ConflictError,
    code: "objective_indicator_retired",
  })
  expect(first.change(versionOf())).toMatchObject({
    constructor: ConflictError,
    code: "objective_indicator_revision_conflict",
  })
})

import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"
import { HealthDesignationValue } from "@open-base/core/safety/health/domain/values/health-designation.value"
import {
  approvalOf,
  designationOf,
  savedDesignationOf,
  designee,
  today,
} from "@open-base/core/safety/health/test/health.test-support"

const context = {
  today,
  actorEmployeeId: crypto.randomUUID(),
  decidedByHuman: true,
  approval: null,
}
const proposed = designationOf()
const designated = designationOf({
  expected_revision: 1,
  status: "designated",
  change: { type: "designated", application_number: 7 },
})

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function change(
  previous: HealthDesignationValue | null,
  input: HealthDesignationValue,
  by: Parameters<typeof HealthDesignationEntity.open>[1],
) {
  const command = new HealthDesignationValue(input)

  return previous
    ? savedDesignationOf(previous).revise(command, by)
    : HealthDesignationEntity.open(command, by)
}

test("案は人の本人だけが記録し、AIの記録は拒否する", () => {
  expect(change(null, designationOf(), context)).toBeInstanceOf(HealthDesignationEntity)
  expect(change(null, designationOf(), { ...context, decidedByHuman: false })).toMatchObject({
    constructor: ForbiddenError,
    code: "health_designation_human_required",
  })
})

test("指定は案を書いた版の申請の承認を求め、本文が違えば拒否する", () => {
  expect(change(proposed, designated, context)).toMatchObject({
    constructor: ConflictError,
    code: "health_designation_approval_required",
  })
  const payload = savedDesignationOf(designationOf()).approvalPayload!
  expect(
    change(proposed, designated, {
      ...context,
      approval: approvalOf(payload),
    }),
  ).toBeInstanceOf(HealthDesignationEntity)
  expect(
    change(proposed, designated, {
      ...context,
      approval: approvalOf({ ...payload, health_designation_revision: 2 }),
    }),
  ).toMatchObject({ constructor: ConflictError, code: "health_designation_approval_mismatch" })
})

test("受諾は指定された本人だけで、受諾した日は今日", () => {
  const acknowledged = designationOf({
    expected_revision: 2,
    status: "designated",
    acknowledged_on: today,
    change: { type: "acknowledged" },
  })
  const state = { ...designated, expected_revision: 1 }
  expect(change(state, acknowledged, context)).toMatchObject({
    constructor: ForbiddenError,
    code: "health_designation_acknowledger_mismatch",
  })
  expect(change(state, acknowledged, { ...context, actorEmployeeId: designee })).toBeInstanceOf(
    HealthDesignationEntity,
  )
  expect(
    change(
      state,
      { ...acknowledged, acknowledged_on: "2027-04-09" },
      { ...context, actorEmployeeId: designee },
    ),
  ).toMatchObject({ constructor: ConflictError, code: "health_designation_acknowledgment_invalid" })
})

test("解除は承認なしで記録でき、受け持つ範囲と立場は変えられない", () => {
  const state = { ...designated, expected_revision: 1 }
  expect(
    change(
      state,
      designationOf({ expected_revision: 2, status: "released", change: { type: "released" } }),
      context,
    ),
  ).toBeInstanceOf(HealthDesignationEntity)
  expect(
    change(
      state,
      designationOf({
        expected_revision: 2,
        status: "released",
        change: { type: "released" },
        scopes: ["stress_check"],
      }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "health_designation_content_fixed" })
  expect(
    change(
      proposed,
      designationOf({ expected_revision: 1, status: "released", change: { type: "released" } }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "health_designation_transition_invalid" })
})

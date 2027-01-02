import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { WhistleblowingExclusionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-exclusion.value"
import { expect, test } from "vitest"
import { WhistleblowingExclusionEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import {
  designee,
  proposer,
  failureOf,
  exclusionOf,
  savedExclusionOf,
} from "@open-base/core/whistleblowing/whistleblowing/test/whistleblowing.test-support"

const asOther = {
  actorEmployeeId: proposer,
  decidedByHuman: true,
  targetDesignated: true,
  openExists: false,
}

/** `previous` の次の版を記録する。null なら最初の版。 */
function change(
  previous: Readonly<WhistleblowingExclusionValue> | null,
  input: Readonly<WhistleblowingExclusionValue>,
  context: Parameters<typeof WhistleblowingExclusionEntity.open>[1],
) {
  const command = new WhistleblowingExclusionValue(input)

  return previous
    ? savedExclusionOf(previous).change(command, context)
    : WhistleblowingExclusionEntity.open(command, context)
}

test("本人の申し出は自分だけを外し、ほかの担当者の記録は指定を持つ別の従業員を外す", () => {
  const self = exclusionOf({ basis: "self_declared" })
  expect(change(null, self, { ...asOther, actorEmployeeId: designee })).toBeInstanceOf(
    WhistleblowingExclusionEntity,
  )
  expect(failureOf(change(null, self, asOther))).toEqual([
    ConflictError,
    "whistleblowing_exclusion_basis_mismatch",
  ])
  expect(
    failureOf(
      change(null, exclusionOf(), {
        ...asOther,
        actorEmployeeId: designee,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_basis_mismatch"])
  expect(change(null, exclusionOf(), asOther)).toBeInstanceOf(WhistleblowingExclusionEntity)
  expect(
    failureOf(
      change(null, exclusionOf(), {
        ...asOther,
        targetDesignated: false,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_target_not_handler"])
  expect(failureOf(change(null, exclusionOf(), { ...asOther, openExists: true }))).toEqual([
    ConflictError,
    "whistleblowing_exclusion_exists",
  ])
  expect(
    failureOf(
      change(null, exclusionOf(), {
        ...asOther,
        decidedByHuman: false,
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_human_handler_required"])
  expect(failureOf(change(null, exclusionOf({ status: "lifted" }), asOther))).toEqual([
    ConflictError,
    "whistleblowing_exclusion_transition_invalid",
  ])
})

test("取り消しはほかの担当者の記録だけで、外された本人も本人の申し出も取り消せない", () => {
  const lifted = exclusionOf({ expected_revision: 1, status: "lifted", reason: "Mistaken." })
  expect(change(exclusionOf(), lifted, asOther)).toBeInstanceOf(WhistleblowingExclusionEntity)
  expect(
    failureOf(
      change(exclusionOf(), lifted, {
        ...asOther,
        actorEmployeeId: designee,
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_exclusion_self_lift"])
  expect(
    failureOf(
      change(
        exclusionOf({ basis: "self_declared" }),
        { ...lifted, basis: "self_declared" },
        asOther,
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_self_declared_permanent"])
  expect(failureOf(change(exclusionOf(), { ...lifted, employee_id: proposer }, asOther))).toEqual([
    ConflictError,
    "whistleblowing_exclusion_content_fixed",
  ])
  expect(
    failureOf(
      change(
        exclusionOf({ expected_revision: 1, status: "lifted" }),
        { ...lifted, expected_revision: 2 },
        asOther,
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_transition_invalid"])
})

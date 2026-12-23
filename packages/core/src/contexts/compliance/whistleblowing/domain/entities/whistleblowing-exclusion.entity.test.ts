import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { type WhistleblowingExclusionValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-exclusion.value"
import { expect, test } from "vitest"
import {
  WhistleblowingExclusionEntity,
  type WhistleblowingExclusionContext,
} from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import {
  designee,
  proposer,
  reportId,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

const exclusionOf = (
  patch: Partial<WhistleblowingExclusionValue> = {},
): Readonly<WhistleblowingExclusionValue> => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  expected_revision: 0,
  report_id: reportId,
  employee_id: designee,
  basis: "recorded",
  status: "excluded",
  reason: "Close relation to the matter.",
  ...patch,
})
const asOther: WhistleblowingExclusionContext = {
  actorEmployeeId: proposer,
  decidedByHuman: true,
  targetDesignated: true,
  openExists: false,
}

test("本人の申し出は自分だけを外し、ほかの担当者の記録は指定を持つ別の従業員を外す", () => {
  const self = exclusionOf({ basis: "self_declared" })
  expect(
    WhistleblowingExclusionEntity.change(null, self, { ...asOther, actorEmployeeId: designee }),
  ).toBeInstanceOf(WhistleblowingExclusionEntity)
  expect(failureOf(WhistleblowingExclusionEntity.change(null, self, asOther))).toEqual([
    ConflictError,
    "whistleblowing_exclusion_basis_mismatch",
  ])
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(null, exclusionOf(), {
        ...asOther,
        actorEmployeeId: designee,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_basis_mismatch"])
  expect(WhistleblowingExclusionEntity.change(null, exclusionOf(), asOther)).toBeInstanceOf(
    WhistleblowingExclusionEntity,
  )
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(null, exclusionOf(), {
        ...asOther,
        targetDesignated: false,
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_target_not_handler"])
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(null, exclusionOf(), { ...asOther, openExists: true }),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_exists"])
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(null, exclusionOf(), {
        ...asOther,
        decidedByHuman: false,
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_human_handler_required"])
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(null, exclusionOf({ status: "lifted" }), asOther),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_transition_invalid"])
})

test("取り消しはほかの担当者の記録だけで、外された本人も本人の申し出も取り消せない", () => {
  const lifted = exclusionOf({ expected_revision: 1, status: "lifted", reason: "Mistaken." })
  expect(WhistleblowingExclusionEntity.change(exclusionOf(), lifted, asOther)).toBeInstanceOf(
    WhistleblowingExclusionEntity,
  )
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(exclusionOf(), lifted, {
        ...asOther,
        actorEmployeeId: designee,
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_exclusion_self_lift"])
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(
        exclusionOf({ basis: "self_declared" }),
        { ...lifted, basis: "self_declared" },
        asOther,
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_self_declared_permanent"])
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(
        exclusionOf(),
        { ...lifted, employee_id: proposer },
        asOther,
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_content_fixed"])
  expect(
    failureOf(
      WhistleblowingExclusionEntity.change(
        exclusionOf({ expected_revision: 1, status: "lifted" }),
        { ...lifted, expected_revision: 2 },
        asOther,
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_exclusion_transition_invalid"])
})

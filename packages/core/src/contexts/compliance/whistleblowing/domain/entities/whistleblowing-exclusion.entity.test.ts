import { type WhistleblowingExclusion } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-exclusion.value"
import { expect, test } from "vitest"
import {
  WhistleblowingExclusionEntity,
  type WhistleblowingExclusionContext,
} from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import {
  designee,
  proposer,
  reportId,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

const exclusionOf = (patch: Partial<WhistleblowingExclusion> = {}): WhistleblowingExclusion => ({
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
  expect(WhistleblowingExclusionEntity.change(null, self, asOther)).toBe(
    "whistleblowing_exclusion_basis_mismatch",
  )
  expect(
    WhistleblowingExclusionEntity.change(null, exclusionOf(), {
      ...asOther,
      actorEmployeeId: designee,
    }),
  ).toBe("whistleblowing_exclusion_basis_mismatch")
  expect(WhistleblowingExclusionEntity.change(null, exclusionOf(), asOther)).toBeInstanceOf(
    WhistleblowingExclusionEntity,
  )
  expect(
    WhistleblowingExclusionEntity.change(null, exclusionOf(), {
      ...asOther,
      targetDesignated: false,
    }),
  ).toBe("whistleblowing_exclusion_target_not_handler")
  expect(
    WhistleblowingExclusionEntity.change(null, exclusionOf(), { ...asOther, openExists: true }),
  ).toBe("whistleblowing_exclusion_exists")
  expect(
    WhistleblowingExclusionEntity.change(null, exclusionOf(), {
      ...asOther,
      decidedByHuman: false,
    }),
  ).toBe("whistleblowing_human_handler_required")
  expect(
    WhistleblowingExclusionEntity.change(null, exclusionOf({ status: "lifted" }), asOther),
  ).toBe("whistleblowing_exclusion_transition_invalid")
})

test("取り消しはほかの担当者の記録だけで、外された本人も本人の申し出も取り消せない", () => {
  const lifted = exclusionOf({ expected_revision: 1, status: "lifted", reason: "Mistaken." })
  expect(WhistleblowingExclusionEntity.change(exclusionOf(), lifted, asOther)).toBeInstanceOf(
    WhistleblowingExclusionEntity,
  )
  expect(
    WhistleblowingExclusionEntity.change(exclusionOf(), lifted, {
      ...asOther,
      actorEmployeeId: designee,
    }),
  ).toBe("whistleblowing_exclusion_self_lift")
  expect(
    WhistleblowingExclusionEntity.change(
      exclusionOf({ basis: "self_declared" }),
      { ...lifted, basis: "self_declared" },
      asOther,
    ),
  ).toBe("whistleblowing_exclusion_self_declared_permanent")
  expect(
    WhistleblowingExclusionEntity.change(
      exclusionOf(),
      { ...lifted, employee_id: proposer },
      asOther,
    ),
  ).toBe("whistleblowing_exclusion_content_fixed")
  expect(
    WhistleblowingExclusionEntity.change(
      exclusionOf({ expected_revision: 1, status: "lifted" }),
      { ...lifted, expected_revision: 2 },
      asOther,
    ),
  ).toBe("whistleblowing_exclusion_transition_invalid")
})

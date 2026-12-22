import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { WhistleblowingDesignationEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { whistleblowingApprovalRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-approval-rules"
import {
  approvalOf,
  designationOf,
  designee,
  stateOf,
  today,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

const human = { today, actorEmployeeId: crypto.randomUUID(), decidedByHuman: true, approval: null }
const proposed = designationOf()
const designated = designationOf({
  expected_revision: 1,
  status: "designated",
  change: { type: "designated", application_number: 7 },
})
const acknowledged = designationOf({
  expected_revision: 2,
  status: "designated",
  acknowledged_on: today,
  change: { type: "acknowledged" },
})

test("案は人の本人だけが書き、最初の版は案に限る", () => {
  expect(WhistleblowingDesignationEntity.change(null, proposed, human)).toBeInstanceOf(
    WhistleblowingDesignationEntity,
  )
  expect(
    failureOf(
      WhistleblowingDesignationEntity.change(null, proposed, { ...human, decidedByHuman: false }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_designation_human_required"])
  expect(failureOf(WhistleblowingDesignationEntity.change(null, designated, human))).toEqual([
    ConflictError,
    "whistleblowing_designation_transition_invalid",
  ])
})

test("指定は案を書いた版を本文に持つ申請の承認を求め、本文が違えば拒否する", () => {
  const payload = whistleblowingApprovalRules.whistleblowingApprovalPayloadOf(proposed, 1)!
  const state = stateOf(proposed)
  expect(failureOf(WhistleblowingDesignationEntity.change(state, designated, human))).toEqual([
    ConflictError,
    "whistleblowing_designation_approval_required",
  ])
  expect(
    WhistleblowingDesignationEntity.change(state, designated, {
      ...human,
      approval: approvalOf(payload),
    }),
  ).toBeInstanceOf(WhistleblowingDesignationEntity)
  expect(
    failureOf(
      WhistleblowingDesignationEntity.change(state, designated, {
        ...human,
        approval: approvalOf({ ...payload, whistleblowing_designation_revision: 2 }),
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_designation_approval_mismatch"])
  expect(
    failureOf(
      WhistleblowingDesignationEntity.change(state, designated, {
        ...human,
        approval: approvalOf(payload, 8),
      }),
    ),
  ).toEqual([ConflictError, "whistleblowing_designation_approval_mismatch"])
})

test("受諾は指定された本人が一度だけ行い、受諾するまで中身を読めない", () => {
  const state = stateOf(designated)
  expect(WhistleblowingDesignationEntity.isEffective(designated)).toBe(false)
  expect(failureOf(WhistleblowingDesignationEntity.change(state, acknowledged, human))).toEqual([
    ForbiddenError,
    "whistleblowing_designation_acknowledger_mismatch",
  ])
  expect(
    WhistleblowingDesignationEntity.change(state, acknowledged, {
      ...human,
      actorEmployeeId: designee,
    }),
  ).toBeInstanceOf(WhistleblowingDesignationEntity)
  expect(WhistleblowingDesignationEntity.isEffective(acknowledged)).toBe(true)
  expect(
    failureOf(
      WhistleblowingDesignationEntity.change(
        stateOf(acknowledged),
        { ...acknowledged, expected_revision: 3 },
        { ...human, actorEmployeeId: designee },
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_designation_acknowledgment_invalid"])
  expect(
    failureOf(
      WhistleblowingDesignationEntity.change(
        state,
        { ...acknowledged, acknowledged_on: "2027-04-09" },
        { ...human, actorEmployeeId: designee },
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_designation_acknowledgment_invalid"])
})

test("指定する従業員と受け持つ種類は最初の版から変えない", () => {
  expect(
    failureOf(
      WhistleblowingDesignationEntity.change(
        stateOf(designated),
        { ...acknowledged, kinds: ["other"] },
        { ...human, actorEmployeeId: designee },
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_designation_content_fixed"])
})

test("解除も案と承認で行い、解除の案の間は受諾した担当者のまま、解除した後は中身を読めない", () => {
  const releaseProposed = designationOf({
    expected_revision: 3,
    status: "release_proposed",
    acknowledged_on: today,
    change: { type: "release_proposed" },
  })
  expect(
    WhistleblowingDesignationEntity.change(stateOf(acknowledged), releaseProposed, human),
  ).toBeInstanceOf(WhistleblowingDesignationEntity)
  expect(WhistleblowingDesignationEntity.isEffective(releaseProposed)).toBe(true)
  const released = designationOf({
    expected_revision: 4,
    status: "released",
    acknowledged_on: today,
    change: { type: "released", application_number: 7 },
  })
  const payload = whistleblowingApprovalRules.whistleblowingApprovalPayloadOf(releaseProposed, 4)!
  expect(payload.whistleblowing_action).toBe("release")
  expect(
    WhistleblowingDesignationEntity.change(stateOf(releaseProposed), released, {
      ...human,
      approval: approvalOf(payload),
    }),
  ).toBeInstanceOf(WhistleblowingDesignationEntity)
  expect(WhistleblowingDesignationEntity.isEffective(released)).toBe(false)
  expect(
    failureOf(
      WhistleblowingDesignationEntity.change(
        stateOf(released),
        { ...releaseProposed, expected_revision: 5 },
        human,
      ),
    ),
  ).toEqual([ConflictError, "whistleblowing_designation_transition_invalid"])
})

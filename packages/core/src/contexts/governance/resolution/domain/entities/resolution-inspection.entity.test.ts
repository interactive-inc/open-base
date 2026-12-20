import { expect, test } from "vitest"
import { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import {
  inspectionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/domain/resolution.test-support"

const human = { today, decidedByHuman: true }

test("請求の対象、請求者、種類、理由、受け付けた日、裁判所の許可を変えず、応じたか拒んだ請求には版を足さない", () => {
  const first = inspectionOf(nextId())
  expect(ResolutionInspectionEntity.change(null, first, human)).toBeInstanceOf(
    ResolutionInspectionEntity,
  )
  const respond = {
    ...first,
    expected_revision: 1,
    status: "complied" as const,
    responded_on: "2027-06-29",
  }
  expect(ResolutionInspectionEntity.change(first, respond, human)).toBeInstanceOf(
    ResolutionInspectionEntity,
  )
  expect(
    ResolutionInspectionEntity.change(
      first,
      { ...respond, court_permission: "Permission X" },
      human,
    ),
  ).toBe("resolution_inspection_content_fixed")
  expect(
    ResolutionInspectionEntity.change(
      first,
      { ...respond, target: { type: "minutes", meeting_id: nextId() } },
      human,
    ),
  ).toBe("resolution_inspection_content_fixed")
  expect(
    ResolutionInspectionEntity.change(respond, { ...respond, expected_revision: 2 }, human),
  ).toBe("resolution_inspection_closed")
  expect(ResolutionInspectionEntity.change(first, first, human)).toBe(
    "resolution_inspection_revision_conflict",
  )
})

test("拒んだ記録は理由を持ち、人の本人だけが残し、日付は受け付けた日から今日までにする", () => {
  const first = inspectionOf(nextId())
  const refuse = {
    ...first,
    expected_revision: 1,
    status: "refused" as const,
    responded_on: "2027-06-29",
    refusal_reason: "The request does not state a reason for exercising rights",
  }
  expect(ResolutionInspectionEntity.change(first, refuse, { today, decidedByHuman: false })).toBe(
    "resolution_human_decision_required",
  )
  expect(ResolutionInspectionEntity.change(first, refuse, human)).toBeInstanceOf(
    ResolutionInspectionEntity,
  )
  expect(() =>
    ResolutionInspectionEntity.change(first, { ...refuse, refusal_reason: null }, human),
  ).toThrow()
  expect(
    ResolutionInspectionEntity.change(first, { ...refuse, responded_on: "2027-06-27" }, human),
  ).toBe("resolution_inspection_responded_before_received")
  expect(
    ResolutionInspectionEntity.change(first, { ...refuse, responded_on: "2027-07-01" }, human),
  ).toBe("resolution_inspection_responded_in_future")
  expect(
    ResolutionInspectionEntity.change(null, { ...first, received_on: "2027-07-01" }, human),
  ).toBe("resolution_inspection_received_in_future")
})

import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import {
  inspectionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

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
  const resolutionInspectionContentFixed = ResolutionInspectionEntity.change(
    first,
    { ...respond, court_permission: "Permission X" },
    human,
  )
  expect(resolutionInspectionContentFixed).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionContentFixed).toMatchObject({
    code: "resolution_inspection_content_fixed",
  })
  const resolutionInspectionContentFixed2 = ResolutionInspectionEntity.change(
    first,
    { ...respond, target: { type: "minutes", meeting_id: nextId() } },
    human,
  )
  expect(resolutionInspectionContentFixed2).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionContentFixed2).toMatchObject({
    code: "resolution_inspection_content_fixed",
  })
  const resolutionInspectionClosed = ResolutionInspectionEntity.change(
    respond,
    { ...respond, expected_revision: 2 },
    human,
  )
  expect(resolutionInspectionClosed).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionClosed).toMatchObject({ code: "resolution_inspection_closed" })
  const resolutionInspectionRevisionConflict = ResolutionInspectionEntity.change(
    first,
    first,
    human,
  )
  expect(resolutionInspectionRevisionConflict).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionRevisionConflict).toMatchObject({
    code: "resolution_inspection_revision_conflict",
  })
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
  const resolutionHumanDecisionRequired = ResolutionInspectionEntity.change(first, refuse, {
    today,
    decidedByHuman: false,
  })
  expect(resolutionHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(resolutionHumanDecisionRequired).toMatchObject({
    code: "resolution_human_decision_required",
  })
  expect(ResolutionInspectionEntity.change(first, refuse, human)).toBeInstanceOf(
    ResolutionInspectionEntity,
  )
  expect(() =>
    ResolutionInspectionEntity.change(first, { ...refuse, refusal_reason: null }, human),
  ).toThrow()
  const resolutionInspectionRespondedBeforeReceived = ResolutionInspectionEntity.change(
    first,
    { ...refuse, responded_on: "2027-06-27" },
    human,
  )
  expect(resolutionInspectionRespondedBeforeReceived).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionRespondedBeforeReceived).toMatchObject({
    code: "resolution_inspection_responded_before_received",
  })
  const resolutionInspectionRespondedInFuture = ResolutionInspectionEntity.change(
    first,
    { ...refuse, responded_on: "2027-07-01" },
    human,
  )
  expect(resolutionInspectionRespondedInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionRespondedInFuture).toMatchObject({
    code: "resolution_inspection_responded_in_future",
  })
  const resolutionInspectionReceivedInFuture = ResolutionInspectionEntity.change(
    null,
    { ...first, received_on: "2027-07-01" },
    human,
  )
  expect(resolutionInspectionReceivedInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionReceivedInFuture).toMatchObject({
    code: "resolution_inspection_received_in_future",
  })
})

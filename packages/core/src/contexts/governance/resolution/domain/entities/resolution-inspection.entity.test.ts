import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ResolutionInspectionEntity } from "@open-base/core/governance/resolution/domain/entities/resolution-inspection.entity"
import { ResolutionInspectionValue } from "@open-base/core/governance/resolution/domain/values/resolution-inspection.value"
import {
  inspectionOf,
  nextId,
  today,
} from "@open-base/core/governance/resolution/test/resolution.test-support"

type Fields = ConstructorParameters<typeof ResolutionInspectionValue>[0]

/** 前の版に、送られた請求の版を足す。 */
function change(
  previous: Fields | null,
  next: Fields,
  context: Readonly<{ today: string; decidedByHuman: boolean }>,
) {
  const command = new ResolutionInspectionValue(next)
  return previous
    ? new ResolutionInspectionEntity({
        version: new ResolutionInspectionValue(previous),
      }).change(command, context)
    : ResolutionInspectionEntity.open(command, context)
}

const human = { today, decidedByHuman: true }

test("請求の対象、請求者、種類、理由、受け付けた日、裁判所の許可を変えず、応じたか拒んだ請求には版を足さない", () => {
  const first = inspectionOf(nextId())
  expect(change(null, first, human)).toBeInstanceOf(ResolutionInspectionEntity)
  const respond = {
    ...first,
    expected_revision: 1,
    status: "complied" as const,
    responded_on: "2027-06-29",
  }
  expect(change(first, respond, human)).toBeInstanceOf(ResolutionInspectionEntity)
  const resolutionInspectionContentFixed = change(
    first,
    { ...respond, court_permission: "Permission X" },
    human,
  )
  expect(resolutionInspectionContentFixed).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionContentFixed).toMatchObject({
    code: "resolution_inspection_content_fixed",
  })
  const resolutionInspectionContentFixed2 = change(
    first,
    { ...respond, target: { type: "minutes", meeting_id: nextId() } },
    human,
  )
  expect(resolutionInspectionContentFixed2).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionContentFixed2).toMatchObject({
    code: "resolution_inspection_content_fixed",
  })
  const resolutionInspectionClosed = change(respond, { ...respond, expected_revision: 2 }, human)
  expect(resolutionInspectionClosed).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionClosed).toMatchObject({ code: "resolution_inspection_closed" })
  const resolutionInspectionRevisionConflict = change(first, first, human)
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
  const resolutionHumanDecisionRequired = change(first, refuse, {
    today,
    decidedByHuman: false,
  })
  expect(resolutionHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(resolutionHumanDecisionRequired).toMatchObject({
    code: "resolution_human_decision_required",
  })
  expect(change(first, refuse, human)).toBeInstanceOf(ResolutionInspectionEntity)
  expect(() => change(first, { ...refuse, refusal_reason: null }, human)).toThrow()
  const resolutionInspectionRespondedBeforeReceived = change(
    first,
    { ...refuse, responded_on: "2027-06-27" },
    human,
  )
  expect(resolutionInspectionRespondedBeforeReceived).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionRespondedBeforeReceived).toMatchObject({
    code: "resolution_inspection_responded_before_received",
  })
  const resolutionInspectionRespondedInFuture = change(
    first,
    { ...refuse, responded_on: "2027-07-01" },
    human,
  )
  expect(resolutionInspectionRespondedInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionRespondedInFuture).toMatchObject({
    code: "resolution_inspection_responded_in_future",
  })
  const resolutionInspectionReceivedInFuture = change(
    null,
    { ...first, received_on: "2027-07-01" },
    human,
  )
  expect(resolutionInspectionReceivedInFuture).toBeInstanceOf(ConflictError)
  expect(resolutionInspectionReceivedInFuture).toMatchObject({
    code: "resolution_inspection_received_in_future",
  })
})

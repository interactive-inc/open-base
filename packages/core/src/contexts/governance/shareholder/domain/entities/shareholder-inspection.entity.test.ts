import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ShareholderInspectionValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"
import { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"
import {
  inspectionOf,
  today,
} from "@open-base/core/governance/shareholder/test/shareholder.test-support"

type Fields = ConstructorParameters<typeof ShareholderInspectionValue>[0]

const change = (
  previous: Fields | null,
  next: Fields,
  context: { today: string; decidedByHuman: boolean },
) => {
  const command = new ShareholderInspectionValue(next)
  return previous
    ? new ShareholderInspectionEntity({
        version: new ShareholderInspectionValue(previous),
      }).change(command, context)
    : ShareholderInspectionEntity.open(command, context)
}

const human = { today, decidedByHuman: true }

test("拒んだ記録は人の本人が125条3項の事由を一つ選んで残し、応じたか拒んだ請求には版を足さない", () => {
  const received = inspectionOf()
  const refused = {
    ...received,
    expected_revision: 1,
    status: "refused" as const,
    responded_on: "2027-04-05",
    refusal_reason: "obstruction_or_common_interest" as const,
  }
  const shareholderHumanDecisionRequired = change(received, refused, {
    today,
    decidedByHuman: false,
  })
  expect(shareholderHumanDecisionRequired).toBeInstanceOf(ForbiddenError)
  expect(shareholderHumanDecisionRequired).toMatchObject({
    code: "shareholder_human_decision_required",
  })
  expect(change(received, refused, human)).toBeInstanceOf(ShareholderInspectionEntity)
  expect(() => change(received, { ...refused, refusal_reason: null }, human)).toThrow()
  const shareholderInspectionClosed = change(
    refused,
    { ...refused, expected_revision: 2, status: "complied", refusal_reason: null },
    human,
  )
  expect(shareholderInspectionClosed).toBeInstanceOf(ConflictError)
  expect(shareholderInspectionClosed).toMatchObject({ code: "shareholder_inspection_closed" })
})

test("請求者、種類、理由、受け付けた日は最初の版から変えず、日付は今日までに限る", () => {
  const received = inspectionOf()
  const next = { ...received, expected_revision: 1, note: "Asked for the purpose" }
  const shareholderInspectionContentFixed = change(
    received,
    { ...next, requester: { type: "creditor", name: "Example Requester" } },
    human,
  )
  expect(shareholderInspectionContentFixed).toBeInstanceOf(ConflictError)
  expect(shareholderInspectionContentFixed).toMatchObject({
    code: "shareholder_inspection_content_fixed",
  })
  expect(change(received, next, human)).toBeInstanceOf(ShareholderInspectionEntity)
  const shareholderInspectionReceivedInFuture = change(
    null,
    inspectionOf({ received_on: "2027-04-11" }),
    human,
  )
  expect(shareholderInspectionReceivedInFuture).toBeInstanceOf(ConflictError)
  expect(shareholderInspectionReceivedInFuture).toMatchObject({
    code: "shareholder_inspection_received_in_future",
  })
  const shareholderInspectionRespondedBeforeReceived = change(
    received,
    { ...next, status: "complied", responded_on: "2027-03-31" },
    human,
  )
  expect(shareholderInspectionRespondedBeforeReceived).toBeInstanceOf(ConflictError)
  expect(shareholderInspectionRespondedBeforeReceived).toMatchObject({
    code: "shareholder_inspection_responded_before_received",
  })
  const shareholderInspectionRespondedInFuture = change(
    received,
    { ...next, status: "complied", responded_on: "2027-04-11" },
    human,
  )
  expect(shareholderInspectionRespondedInFuture).toBeInstanceOf(ConflictError)
  expect(shareholderInspectionRespondedInFuture).toMatchObject({
    code: "shareholder_inspection_responded_in_future",
  })
  const shareholderInspectionRevisionConflict = change(received, received, human)
  expect(shareholderInspectionRevisionConflict).toBeInstanceOf(ConflictError)
  expect(shareholderInspectionRevisionConflict).toMatchObject({
    code: "shareholder_inspection_revision_conflict",
  })
})

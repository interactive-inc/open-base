import { expect, test } from "vitest"
import { ShareholderInspectionEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder-inspection.entity"
import {
  inspectionOf,
  today,
} from "@open-base/core/governance/shareholder/domain/shareholder.test-support"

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
  expect(
    ShareholderInspectionEntity.change(received, refused, { today, decidedByHuman: false }),
  ).toBe("shareholder_human_decision_required")
  expect(ShareholderInspectionEntity.change(received, refused, human)).toBeInstanceOf(
    ShareholderInspectionEntity,
  )
  expect(() =>
    ShareholderInspectionEntity.change(received, { ...refused, refusal_reason: null }, human),
  ).toThrow()
  expect(
    ShareholderInspectionEntity.change(
      refused,
      { ...refused, expected_revision: 2, status: "complied", refusal_reason: null },
      human,
    ),
  ).toBe("shareholder_inspection_closed")
})

test("請求者、種類、理由、受け付けた日は最初の版から変えず、日付は今日までに限る", () => {
  const received = inspectionOf()
  const next = { ...received, expected_revision: 1, note: "Asked for the purpose" }
  expect(
    ShareholderInspectionEntity.change(
      received,
      { ...next, requester: { type: "creditor", name: "Example Requester" } },
      human,
    ),
  ).toBe("shareholder_inspection_content_fixed")
  expect(ShareholderInspectionEntity.change(received, next, human)).toBeInstanceOf(
    ShareholderInspectionEntity,
  )
  expect(
    ShareholderInspectionEntity.change(null, inspectionOf({ received_on: "2027-04-11" }), human),
  ).toBe("shareholder_inspection_received_in_future")
  expect(
    ShareholderInspectionEntity.change(
      received,
      { ...next, status: "complied", responded_on: "2027-03-31" },
      human,
    ),
  ).toBe("shareholder_inspection_responded_before_received")
  expect(
    ShareholderInspectionEntity.change(
      received,
      { ...next, status: "complied", responded_on: "2027-04-11" },
      human,
    ),
  ).toBe("shareholder_inspection_responded_in_future")
  expect(ShareholderInspectionEntity.change(received, received, human)).toBe(
    "shareholder_inspection_revision_conflict",
  )
})

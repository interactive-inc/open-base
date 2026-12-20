import { expect, test } from "vitest"
import { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import { chair, committeeOf } from "@open-base/core/safety/committee/domain/committee.test-support"

test("設置の版は理由を持たず、議長は一人", () => {
  expect(CommitteeEntity.change(null, committeeOf())).toBeInstanceOf(CommitteeEntity)
  expect(CommitteeEntity.change(null, committeeOf({ reason: "x" }))).toBe(
    "committee_first_revision_invalid",
  )
  expect(
    CommitteeEntity.change(
      null,
      committeeOf({
        members: [
          { employee_id: chair, seat: "chair", recommended: false },
          { employee_id: crypto.randomUUID(), seat: "chair", recommended: false },
        ],
      }),
    ),
  ).toBe("committee_chair_invalid")
  expect(() =>
    CommitteeEntity.change(
      null,
      committeeOf({
        members: [
          { employee_id: chair, seat: "chair", recommended: false },
          { employee_id: chair, seat: "other", recommended: true },
        ],
      }),
    ),
  ).toThrow()
})

test("種類は変えず、解散した委員会には版を足さず、二つ目からの版は理由を持つ", () => {
  const first = committeeOf()
  expect(CommitteeEntity.change(first, committeeOf({ expected_revision: 1 }))).toBe(
    "committee_reason_required",
  )
  expect(
    CommitteeEntity.change(
      first,
      committeeOf({ expected_revision: 1, kind: "safety", reason: "x" }),
    ),
  ).toBe("committee_kind_fixed")
  const dissolved = committeeOf({ expected_revision: 1, status: "dissolved", reason: "Merged." })
  expect(CommitteeEntity.change(first, dissolved)).toBeInstanceOf(CommitteeEntity)
  expect(
    CommitteeEntity.change(dissolved, committeeOf({ expected_revision: 2, reason: "Again." })),
  ).toBe("committee_dissolved")
})

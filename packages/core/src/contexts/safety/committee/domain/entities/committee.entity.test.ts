import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { CommitteeEntity } from "@open-base/core/safety/committee/domain/entities/committee.entity"
import { chair, committeeOf } from "@open-base/core/safety/committee/test/committee.test-support"
import { CommitteeChangeValue } from "@open-base/core/safety/committee/domain/values/committee-change.value"

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeCommittee(previous: CommitteeChangeValue | null, input: CommitteeChangeValue) {
  const command = new CommitteeChangeValue(input)

  return previous
    ? CommitteeEntity.from(new CommitteeChangeValue(previous)).change(command)
    : CommitteeEntity.open(command)
}

test("設置の版は理由を持たず、議長は一人", () => {
  expect(changeCommittee(null, committeeOf())).toBeInstanceOf(CommitteeEntity)
  expect(changeCommittee(null, committeeOf({ reason: "x" }))).toMatchObject({
    constructor: ConflictError,
    code: "committee_first_revision_invalid",
  })
  expect(
    changeCommittee(
      null,
      committeeOf({
        members: [
          { employee_id: chair, seat: "chair", recommended: false },
          { employee_id: crypto.randomUUID(), seat: "chair", recommended: false },
        ],
      }),
    ),
  ).toMatchObject({ constructor: ConflictError, code: "committee_chair_invalid" })
  expect(() =>
    changeCommittee(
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
  expect(changeCommittee(first, committeeOf({ expected_revision: 1 }))).toMatchObject({
    constructor: ConflictError,
    code: "committee_reason_required",
  })
  expect(
    changeCommittee(first, committeeOf({ expected_revision: 1, kind: "safety", reason: "x" })),
  ).toMatchObject({ constructor: ConflictError, code: "committee_kind_fixed" })
  const dissolved = committeeOf({ expected_revision: 1, status: "dissolved", reason: "Merged." })
  expect(changeCommittee(first, dissolved)).toBeInstanceOf(CommitteeEntity)
  expect(
    changeCommittee(dissolved, committeeOf({ expected_revision: 2, reason: "Again." })),
  ).toMatchObject({ constructor: ConflictError, code: "committee_dissolved" })
})

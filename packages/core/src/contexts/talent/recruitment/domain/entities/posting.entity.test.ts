import { expect, test } from "vitest"
import { PostingEntity } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"
import { PostingChangeValue } from "@open-base/core/talent/recruitment/domain/values/posting-change.value"
import {
  conditions,
  interviewer,
  posting,
  selector,
} from "@open-base/core/talent/recruitment/test/recruitment-command.test-support"

const revised = {
  ...posting,
  expected_revision: 1,
  retention_days: 90,
  change: { type: "revised" },
  reason: "Shorter retention",
} as const

test("求人は選考に関わる人が開き、変える人は前後の版で選考に関わる人でなければならない", () => {
  const opened = PostingEntity.change(null, posting, selector)
  if (typeof opened === "string") throw new Error(opened)
  expect(PostingEntity.change(null, posting, crypto.randomUUID())).toBe(
    "recruitment_selector_required",
  )
  expect(
    PostingEntity.change(
      toPostingRecord(opened),
      { ...revised, selectors: [interviewer] },
      selector,
    ),
  ).toBe("recruitment_selector_required")
  expect(typeof PostingEntity.change(toPostingRecord(opened), revised, selector)).not.toBe("string")
  expect(
    PostingEntity.change(toPostingRecord(opened), { ...revised, retention_days: 180 }, selector),
  ).toBe("invalid_recruitment_posting_transition")
  expect(
    PostingEntity.change(toPostingRecord(opened), { ...revised, expected_revision: 2 }, selector),
  ).toBe("recruitment_posting_revision_conflict")
})

test("締切と再開は内容を変えず、締め切った求人は訂正だけを受け付ける", () => {
  const opened = PostingEntity.change(null, posting, selector)
  if (typeof opened === "string") throw new Error(opened)
  const closed = PostingEntity.change(
    toPostingRecord(opened),
    {
      ...posting,
      expected_revision: 1,
      status: "closed",
      change: { type: "closed" },
      reason: "Filled",
    },
    selector,
  )
  if (typeof closed === "string") throw new Error(closed)
  expect(
    PostingEntity.change(toPostingRecord(closed), { ...revised, expected_revision: 2 }, selector),
  ).toBe("invalid_recruitment_posting_transition")
  expect(
    typeof PostingEntity.change(
      toPostingRecord(closed),
      { ...revised, expected_revision: 2, status: "closed", change: { type: "corrected" } },
      selector,
    ),
  ).not.toBe("string")
  expect(
    PostingEntity.change(
      toPostingRecord(closed),
      { ...revised, expected_revision: 2, change: { type: "reopened" } },
      selector,
    ),
  ).toBe("invalid_recruitment_posting_transition")
})

test("短時間か有期の求人だけが追加の明示事項を持ち、段階と選考に関わる人は重ならない", () => {
  const nonRegular = {
    pay_raise: true,
    retirement_allowance: false,
    bonus: true,
    consultation_contact: "Human resources desk",
    treatment_explanation: "You may ask for an explanation of differences in treatment",
  }
  for (const [value, valid] of [
    [{ ...conditions, part_time: true }, false],
    [{ ...conditions, part_time: true, non_regular: nonRegular }, true],
    [{ ...conditions, non_regular: nonRegular }, false],
    [
      {
        ...conditions,
        contract: {
          type: "fixed",
          term: "One year",
          renewal: "May renew",
          renewal_limit: null,
          conversion: null,
        },
        non_regular: nonRegular,
      },
      true,
    ],
  ] as const)
    expect(PostingChangeValue.schema.safeParse({ ...posting, conditions: value }).success).toBe(
      valid,
    )
  for (const invalid of [
    { stages: ["A", "A"] },
    { selectors: [selector, selector] },
    { selectors: [] },
    { status: "closed" },
  ])
    expect(PostingChangeValue.schema.safeParse({ ...posting, ...invalid }).success).toBe(false)
})

function toPostingRecord(value: PostingEntity) {
  return {
    id: value.id,
    expected_revision: value.baseRevision,
    name: value.name,
    conditions: value.conditions,
    stages: value.stages,
    selectors: value.selectors,
    retention_days: value.retentionDays,
    status: value.status,
    change: value.change,
    reason: value.reason,
  }
}

import { ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PostingEntity } from "@open-base/core/recruitment/recruitment/domain/entities/posting.entity"
import { PostingChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/posting-change.value"
import {
  conditions,
  interviewer,
  posting,
  selector,
} from "@open-base/core/recruitment/recruitment/test/recruitment-command.test-support"

/** 前の版があれば次の版を、無ければ最初の版を足す。 */
function changePosting(
  previous: PostingEntity | null,
  fields: ConstructorParameters<typeof PostingChangeValue>[0],
  employeeId: string,
) {
  const command = new PostingChangeValue(fields)

  return previous ? previous.change(command, employeeId) : PostingEntity.open(command, employeeId)
}

const revised = {
  ...posting,
  expected_revision: 1,
  retention_days: 90,
  change: { type: "revised" },
  reason: "Shorter retention",
} as const

test("求人は選考に関わる人が開き、変える人は前後の版で選考に関わる人でなければならない", () => {
  const opened = changePosting(null, posting, selector)
  if (opened instanceof ApplicationError) {
    throw opened
  }
  expect(changePosting(null, posting, crypto.randomUUID())).toMatchObject({
    constructor: ForbiddenError,
    code: "recruitment_selector_required",
  })
  expect(changePosting(opened, { ...revised, selectors: [interviewer] }, selector)).toMatchObject({
    constructor: ForbiddenError,
    code: "recruitment_selector_required",
  })
  expect(changePosting(opened, revised, selector)).toBeInstanceOf(PostingEntity)
  expect(changePosting(opened, { ...revised, retention_days: 180 }, selector)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_posting_transition",
  })
  expect(changePosting(opened, { ...revised, expected_revision: 2 }, selector)).toMatchObject({
    constructor: ConflictError,
    code: "recruitment_posting_revision_conflict",
  })
})

test("締切と再開は内容を変えず、締め切った求人は訂正だけを受け付ける", () => {
  const opened = changePosting(null, posting, selector)
  if (opened instanceof ApplicationError) {
    throw opened
  }
  const closed = changePosting(
    opened,
    {
      ...posting,
      expected_revision: 1,
      status: "closed",
      change: { type: "closed" },
      reason: "Filled",
    },
    selector,
  )
  if (closed instanceof ApplicationError) {
    throw closed
  }
  expect(changePosting(closed, { ...revised, expected_revision: 2 }, selector)).toMatchObject({
    constructor: ConflictError,
    code: "invalid_recruitment_posting_transition",
  })
  expect(
    changePosting(
      closed,
      { ...revised, expected_revision: 2, status: "closed", change: { type: "corrected" } },
      selector,
    ),
  ).toBeInstanceOf(PostingEntity)
  expect(
    changePosting(
      closed,
      { ...revised, expected_revision: 2, change: { type: "reopened" } },
      selector,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_recruitment_posting_transition" })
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
  ] as const) {
    const build = () => new PostingChangeValue({ ...posting, conditions: value })
    if (valid) {
      expect(build().conditions).toEqual(value)
    } else {
      expect(build).toThrow()
    }
  }
  for (const invalid of [
    { stages: ["A", "A"] },
    { selectors: [selector, selector] },
    { selectors: [] },
    { status: "closed" as const },
  ]) {
    expect(() => new PostingChangeValue({ ...posting, ...invalid })).toThrow()
  }
})

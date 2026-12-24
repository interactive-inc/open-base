import { ApplicationError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ReviewEvaluationPolicyValue } from "@open-base/core/talent/review/domain/values/review-evaluation-policy.value"

/** 成功した値だけを取り出す。失敗が返ればテストを止める。 */
function succeeded<T>(result: T): Exclude<T, ApplicationError> {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result as Exclude<T, ApplicationError>
}

const declaration = {
  version: 1,
  scale: [
    { value: 1, label: "改善" },
    { value: 3, label: "標準" },
    { value: 7, label: "期待超過" },
  ],
  sections: [
    { key: "mbo", name: "目標", weight: 70 },
    { key: "behavior", name: "行動", weight: 30 },
  ],
}
const goals = [
  { id: "first", section_key: "mbo", weight: 100 },
  { id: "second", section_key: "behavior", weight: 100 },
]

test("期間ごとの区分配分と尺度で集計し、入力と値を変更不能に保つ", () => {
  const policy = succeeded(ReviewEvaluationPolicyValue.create(declaration))
  const summary = policy.summarize(goals, [
    { goal_id: "first", score: 7 },
    { goal_id: "second", score: 3 },
  ])
  expect(summary).toMatchObject({ weighted_score: 5.8, normalized_score: 80 })
  expect(Object.isFrozen(policy.sections[0])).toBe(true)
  expect(Object.isFrozen(policy.scale)).toBe(true)
  expect(declaration.sections[0]!.weight).toBe(70)
  expect(policy.validateScore(5)).toMatchObject({
    constructor: UnprocessableError,
    code: "invalid_assessment",
  })
})

test("配分の不足・区分の重複・逆順や重複した尺度を拒否する", () => {
  expect(
    ReviewEvaluationPolicyValue.create({
      ...declaration,
      sections: [{ key: "mbo", name: "目標", weight: 70 }],
    }),
  ).toMatchObject({ constructor: UnprocessableError, code: "invalid_evaluation_policy" })
  expect(
    ReviewEvaluationPolicyValue.create({
      ...declaration,
      sections: [
        { key: "mbo", name: "目標", weight: 50 },
        { key: "mbo", name: "重複", weight: 50 },
      ],
    }),
  ).toMatchObject({ constructor: UnprocessableError, code: "invalid_evaluation_policy" })
  expect(
    ReviewEvaluationPolicyValue.create({ ...declaration, scale: [...declaration.scale].reverse() }),
  ).toMatchObject({ constructor: UnprocessableError, code: "invalid_evaluation_policy" })
  expect(
    ReviewEvaluationPolicyValue.create({
      ...declaration,
      scale: [declaration.scale[0], declaration.scale[0]],
    }),
  ).toMatchObject({ constructor: UnprocessableError, code: "invalid_evaluation_policy" })
})

test("提出では区分ごとの重み100と全区分の目標・評価を要求する", () => {
  const policy = succeeded(ReviewEvaluationPolicyValue.create(declaration))
  expect(policy.validateGoals([goals[0]!], true)).toMatchObject({
    constructor: UnprocessableError,
    code: "goal_weights_must_total_100",
  })
  expect(policy.validateGoals([{ ...goals[0]!, section_key: "unknown" }], false)).toMatchObject({
    constructor: UnprocessableError,
    code: "unknown_evaluation_section",
  })
  expect(policy.validateGoals([{ ...goals[0]!, weight: 1.5 }], false)).toMatchObject({
    constructor: UnprocessableError,
    code: "invalid_goal_weights",
  })
  expect(policy.validateGoals([goals[0]!, goals[0]!], false)).toMatchObject({
    constructor: UnprocessableError,
    code: "duplicate_goal",
  })
  expect(policy.summarize(goals, [{ goal_id: "first", score: 7 }])).toMatchObject({
    constructor: UnprocessableError,
    code: "assessments_must_cover_each_goal",
  })
  expect(
    policy.summarize(goals, [
      { goal_id: "first", score: 7 },
      { goal_id: "foreign", score: 3 },
    ]),
  ).toMatchObject({ constructor: UnprocessableError, code: "assessments_must_cover_each_goal" })
  expect(
    policy.summarize(goals, [
      { goal_id: "first", score: 7 },
      { goal_id: "second", score: 5 },
    ]),
  ).toMatchObject({ constructor: UnprocessableError, code: "invalid_assessment" })
})

test("区分の点に小数の誤差を残さず、境目の正規化点を切り上げる", () => {
  const policy = succeeded(
    ReviewEvaluationPolicyValue.create({
      version: 1,
      scale: [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) })),
      sections: [
        { key: "mbo", name: "目標", weight: 5 },
        { key: "behavior", name: "行動", weight: 95 },
      ],
    }),
  )
  const weighted = [
    { id: "first", section_key: "mbo", weight: 1 },
    { id: "second", section_key: "mbo", weight: 99 },
    { id: "third", section_key: "behavior", weight: 100 },
  ]
  // 3.01 は、割ってから足すと 3.0100000000000002 になる。
  expect(
    policy.summarize(weighted, [
      { goal_id: "first", score: 4 },
      { goal_id: "second", score: 3 },
      { goal_id: "third", score: 1 },
    ]),
  ).toMatchObject({ sections: [{ weighted_score: 3.01 }, { weighted_score: 1 }] })
  // (4.049 - 1) / 4 は 76.225% ちょうど。割ってから足すと境目を下回り、76.22 になる。
  expect(
    policy.summarize(weighted, [
      { goal_id: "first", score: 3 },
      { goal_id: "second", score: 5 },
      { goal_id: "third", score: 4 },
    ]),
  ).toMatchObject({ weighted_score: 4.049, normalized_score: 76.23 })
})

import { ReviewWeightingValue } from "@open-base/core/review/review/domain/values/review-weighting.value"
import { ReviewEvaluationPolicyValue } from "@open-base/core/review/review/domain/values/review-evaluation-policy.value"
import { expect, test } from "vitest"

const scale = [1, 2, 3, 4, 5].map((value) => ({ value }))
const sections = [
  { key: "main", weight: 50, name: "目標" },
  { key: "other", weight: 30, name: "行動" },
  { key: "note", weight: 20, name: "記述", requires_score: false },
]
const goals = [
  { id: "a", section_key: "main", weight: 60 },
  { id: "b", section_key: "other", weight: 20 },
  { id: "c", section_key: "note", weight: 20 },
]
const assessments = [
  { goal_id: "b", score: 2 },
  { goal_id: "a", score: 4 },
]

test("全体配点では区分の重みを再度掛けず、記述だけの20を引いた80で割る", () => {
  const rule = new ReviewWeightingValue({ scale, sections, weight_mode: "overall" })
  expect(rule.goalError(goals, true)).toBeNull()
  const scores = rule.scoresByGoal(goals, assessments)!
  const result = {
    weighted_score: 3.5,
    normalized_score: 62.5,
    sections: [
      { ...sections[0], weighted_score: 4 },
      { ...sections[1], weighted_score: 2 },
      { ...sections[2], weighted_score: 0 },
    ],
  }
  expect(rule.summarize(goals, scores)).toEqual(result)
  expect(rule.summarize(goals.toReversed(), scores)).toEqual(result)
  expect(() => rule.summarize(goals, new Map())).toThrow(RangeError)
  expect(rule.goalError(goals.slice(0, 2), true)).toBe("goal_weights_must_total_100")
  expect(rule.goalError([{ id: "c", section_key: "note", weight: 100 }], true)).toBe(
    "goal_weights_must_total_100",
  )
})

test("区分ごとに100を求め、記述の区分の配点を得点に入れない", () => {
  const rule = new ReviewWeightingValue({ scale, sections })
  expect(rule.goalError(goals, false)).toBeNull()
  expect(rule.goalError(goals, true)).toBe("goal_weights_must_total_100")
  const submitted = goals.map((goal) => ({ ...goal, weight: 100 }))
  expect(rule.goalError(submitted, true)).toBeNull()
  expect(rule.summarize(submitted, rule.scoresByGoal(submitted, assessments)!)).toMatchObject({
    weighted_score: 3.25,
    normalized_score: 56.25,
  })
})

test("不足・重複・誤った対象を検出し、0点を未回答として扱わない", () => {
  const rule = new ReviewWeightingValue({
    scale: [{ value: 0 }, ...scale],
    sections,
    weight_mode: "overall",
  })
  const zero = { goal_id: "a", score: 0 }
  expect(rule.scoresByGoal(goals, [zero])).toBeNull()
  expect(rule.scoresByGoal(goals, [zero, zero])).toBeNull()
  expect(rule.scoresByGoal(goals, [zero, { goal_id: "d", score: 3 }])).toBeNull()
  expect(rule.scoresByGoal(goals, [...assessments, { goal_id: "c", score: 3 }])).toBeNull()
  const scores = rule.scoresByGoal(goals, [zero, { goal_id: "b", score: 5 }])!
  expect(rule.summarize(goals, scores)).toMatchObject({
    weighted_score: 1.25,
    normalized_score: 25,
  })
})

test("標準の方針は区分別のまま、配点、回答の対応、点の尺度の順で断る", () => {
  const policy = ReviewEvaluationPolicyValue.create()
  if (policy instanceof Error) {
    throw policy
  }
  const replies = [{ goal_id: "different", score: 90 }]
  const goal = { id: "one", section_key: "mbo", weight: 100 }
  expect(policy.summarize([goal, goal], replies)).toMatchObject({ code: "duplicate_goal" })
  expect(policy.summarize([goal], replies)).toMatchObject({
    code: "assessments_must_cover_each_goal",
  })
  expect(policy.summarize([goal], [{ goal_id: "one", score: 90 }])).toMatchObject({
    code: "invalid_assessment",
  })
  expect(
    ReviewEvaluationPolicyValue.create({ ...policy.terms(), weight_mode: "overall" }),
  ).toMatchObject({ code: "invalid_evaluation_policy" })
})

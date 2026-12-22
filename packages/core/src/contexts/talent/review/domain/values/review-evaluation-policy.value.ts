import { UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"

const standardReviewEvaluationPolicy = {
  version: 1 as const,
  scale: [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value) })),
  sections: [{ key: "mbo", name: "目標", weight: 100 }],
}
const reviewEvaluationPolicySchema = z
  .strictObject({
    version: z.literal(1),
    scale: z
      .array(
        z.strictObject({
          value: z.number().int().min(0).max(100),
          label: z.string().trim().min(1).max(200),
        }),
      )
      .min(2)
      .max(20),
    sections: z
      .array(
        z.strictObject({
          key: z.string().regex(/^[a-z][a-z0-9_-]{0,49}$/),
          name: z.string().trim().min(1).max(200),
          weight: z.number().int().min(1).max(100),
        }),
      )
      .min(1)
      .max(10),
  })
  .superRefine((policy, context) => {
    if (
      policy.scale.some(
        (entry, index) => index > 0 && entry.value <= policy.scale[index - 1]!.value,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["scale"],
        message: "scale values must be strictly increasing",
      })
    }
    if (new Set(policy.sections.map((section) => section.key)).size !== policy.sections.length) {
      context.addIssue({
        code: "custom",
        path: ["sections"],
        message: "section keys must be unique",
      })
    }
    if (policy.sections.reduce((total, section) => total + section.weight, 0) !== 100) {
      context.addIssue({
        code: "custom",
        path: ["sections"],
        message: "section weights must total 100",
      })
    }
  })
export type ReviewEvaluationPolicyData = z.infer<typeof reviewEvaluationPolicySchema>
type Props = Readonly<ReviewEvaluationPolicyData>

type Goal = Readonly<{ id: string; section_key: string; weight: number }>
type Assessment = Readonly<{ goal_id: string; score: number }>

/** 期間に固定した区分・配分・評価尺度。点数の集計だけを行い、処遇を判断しない。 */
export class ReviewEvaluationPolicyValue {
  readonly version
  readonly scale
  readonly sections

  private constructor(props: Props) {
    this.version = props.version
    this.scale = props.scale
    this.sections = props.sections
    Object.freeze(this)
  }

  static create(
    input: unknown = standardReviewEvaluationPolicy,
  ): ReviewEvaluationPolicyValue | UnprocessableError {
    const parsed = reviewEvaluationPolicySchema.safeParse(input)

    if (!parsed.success) {
      return new UnprocessableError("invalid_evaluation_policy")
    }

    parsed.data.scale.forEach(Object.freeze)
    parsed.data.sections.forEach(Object.freeze)
    Object.freeze(parsed.data.scale)
    Object.freeze(parsed.data.sections)

    return new ReviewEvaluationPolicyValue(Object.freeze(parsed.data))
  }

  /** 版と承認対象に固定する評価制度の項目。 */
  terms(): Readonly<ReviewEvaluationPolicyData> {
    return Object.freeze({ version: this.version, scale: this.scale, sections: this.sections })
  }

  /** 目標の配分と区分を確かめる。問題が無ければ null。 */
  validateGoals(goals: ReadonlyArray<Goal>, submitted: boolean): UnprocessableError | null {
    if (new Set(goals.map((goal) => goal.id)).size !== goals.length) {
      return new UnprocessableError("duplicate_goal")
    }

    if (
      goals.some((goal) => !Number.isInteger(goal.weight) || goal.weight < 1 || goal.weight > 100)
    ) {
      return new UnprocessableError("invalid_goal_weights")
    }

    if (goals.some((goal) => !this.sections.some((section) => section.key === goal.section_key))) {
      return new UnprocessableError("unknown_evaluation_section")
    }

    if (
      submitted &&
      this.sections.some(
        (section) =>
          goals
            .filter((goal) => goal.section_key === section.key)
            .reduce((sum, goal) => sum + goal.weight, 0) !== 100,
      )
    ) {
      return new UnprocessableError("goal_weights_must_total_100")
    }

    return null
  }

  /** 点数が評価尺度にあるかを確かめる。問題が無ければ null。 */
  validateScore(score: number): UnprocessableError | null {
    return this.scale.some((entry) => entry.value === score)
      ? null
      : new UnprocessableError("invalid_assessment")
  }

  summarize(goals: ReadonlyArray<Goal>, assessments: ReadonlyArray<Assessment>) {
    const refused = this.validateGoals(goals, true)

    if (refused) {
      return refused
    }

    if (
      new Set(assessments.map((assessment) => assessment.goal_id)).size !== goals.length ||
      assessments.length !== goals.length ||
      goals.some((goal) => !assessments.some((assessment) => assessment.goal_id === goal.id))
    ) {
      return new UnprocessableError("assessments_must_cover_each_goal")
    }

    for (const assessment of assessments) {
      const invalid = this.validateScore(assessment.score)

      if (invalid) {
        return invalid
      }
    }

    const sections = this.sections.map((section) => ({
      ...section,
      weighted_score: goals
        .filter((goal) => goal.section_key === section.key)
        .reduce(
          (sum, goal) =>
            sum +
            (assessments.find((assessment) => assessment.goal_id === goal.id)!.score *
              goal.weight) /
              100,
          0,
        ),
    }))

    const score = sections.reduce(
      (sum, section) => sum + (section.weighted_score * section.weight) / 100,
      0,
    )

    const minimum = this.scale[0]!.value
    const maximum = this.scale.at(-1)!.value

    return {
      weighted_score: Math.round(score * 10000) / 10000,
      normalized_score: Math.round(((score - minimum) / (maximum - minimum)) * 10000) / 100,
      sections,
    }
  }

  static readonly standardReviewEvaluationPolicy = standardReviewEvaluationPolicy
  static readonly schema = reviewEvaluationPolicySchema
}

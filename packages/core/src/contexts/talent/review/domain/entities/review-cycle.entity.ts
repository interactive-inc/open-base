import { ApplicationError, UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"
import { ReviewEvaluationPolicyValue } from "@open-base/core/talent/review/domain/values/review-evaluation-policy.value"

const date = z.iso.date()
export const cycleSchema = z.strictObject({
  id: z.uuid().lowercase(),
  name: z.string().trim().min(1).max(200),
  starts_on: date,
  ends_on: date,
  evaluation_policy: ReviewEvaluationPolicyValue.schema.default(() =>
    structuredClone(ReviewEvaluationPolicyValue.standardReviewEvaluationPolicy),
  ),
  goals_procedure_key: z.string().min(1),
  evaluation_procedure_key: z.string().min(1),
  created_by_account_id: z.uuid(),
  created_at: z.iso.datetime(),
})
export type ReviewCycleData = z.infer<typeof cycleSchema>

type Props = Readonly<{
  id: string
  name: string
  startsOn: string
  endsOn: string
  evaluationPolicy: {
    version: 1
    scale: { value: number; label: string }[]
    sections: { key: string; name: string; weight: number }[]
  }
  goalsProcedureKey: string
  evaluationProcedureKey: string
  createdByAccountId: string
  createdAt: string
}>

/** 一つの評価期間と、その期間で固定する二つの承認規程への参照。 */
export class ReviewCycleEntity {
  readonly id
  readonly name
  readonly startsOn
  readonly endsOn
  readonly evaluationPolicy
  readonly goalsProcedureKey
  readonly evaluationProcedureKey
  readonly createdByAccountId
  readonly createdAt

  private constructor(props: Props) {
    this.id = props.id
    this.name = props.name
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.evaluationPolicy = props.evaluationPolicy
    this.goalsProcedureKey = props.goalsProcedureKey
    this.evaluationProcedureKey = props.evaluationProcedureKey
    this.createdByAccountId = props.createdByAccountId
    this.createdAt = props.createdAt
    Object.freeze(this)
  }
  static create(input: unknown): ReviewCycleEntity | UnprocessableError {
    const parsed = cycleSchema.safeParse(input)
    if (!parsed.success || parsed.data.starts_on > parsed.data.ends_on)
      return new UnprocessableError("invalid_review_period")
    const policy = ReviewEvaluationPolicyValue.create(parsed.data.evaluation_policy)
    if (policy instanceof ApplicationError) return policy
    parsed.data.evaluation_policy = policy.terms()
    return new ReviewCycleEntity({
      id: parsed.data.id,
      name: parsed.data.name,
      startsOn: parsed.data.starts_on,
      endsOn: parsed.data.ends_on,
      evaluationPolicy: parsed.data.evaluation_policy,
      goalsProcedureKey: parsed.data.goals_procedure_key,
      evaluationProcedureKey: parsed.data.evaluation_procedure_key,
      createdByAccountId: parsed.data.created_by_account_id,
      createdAt: parsed.data.created_at,
    })
  }
}

import { ApplicationError, UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { ReviewPhaseValue } from "@open-base/core/review/review/domain/values/review-phase.value"
import { ReviewEvaluationPolicyValue } from "@open-base/core/review/review/domain/values/review-evaluation-policy.value"

/** 評価制度は値オブジェクトが確かめる。省いたときは標準の制度になる。 */
const policySchema = z
  .unknown()
  .optional()
  .transform((value, context) => {
    const policy = ReviewEvaluationPolicyValue.create(value)

    if (policy instanceof ApplicationError) {
      context.addIssue({ code: "custom", message: policy.code })

      return z.NEVER
    }

    return policy
  })

const date = z.iso.date()
const schema = z.strictObject({
  id: z.uuid().lowercase(),
  name: z.string().trim().min(1).max(200),
  startsOn: date,
  endsOn: date,
  targetEmployeeIds: z
    .array(z.string().regex(/^\S{1,128}$/))
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length)
    .optional(),
  evaluationPolicy: policySchema,
  goalsProcedureKey: z.string().min(1),
  evaluationProcedureKey: z.string().min(1),
  createdByAccountId: z.uuid(),
  createdAt: z.iso.datetime(),
})
type Props = z.output<typeof schema>

/** 確かめる前の内容。評価制度は省くと標準の制度になる。 */
type Fields = Readonly<z.input<typeof schema>>

/** 一つの評価期間と、その期間で固定する二つの承認規程への参照。 */
export class ReviewCycleEntity {
  readonly id
  readonly name
  readonly startsOn
  readonly targetEmployeeIds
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
    this.targetEmployeeIds = props.targetEmployeeIds && Object.freeze(props.targetEmployeeIds)
    this.evaluationPolicy = props.evaluationPolicy
    this.goalsProcedureKey = props.goalsProcedureKey
    this.evaluationProcedureKey = props.evaluationProcedureKey
    this.createdByAccountId = props.createdByAccountId
    this.createdAt = props.createdAt
    Object.freeze(this)
  }
  static create(input: Fields): ReviewCycleEntity | UnprocessableError {
    const parsed = schema.safeParse(input)

    if (!parsed.success || parsed.data.startsOn > parsed.data.endsOn) {
      return new UnprocessableError("invalid_review_period")
    }

    return new ReviewCycleEntity(parsed.data)
  }

  /** 段階の承認で使う手続きの鍵。 */
  procedureKeyOf(phase: ReviewPhaseValue): string {
    return phase.value === "goals" ? this.goalsProcedureKey : this.evaluationProcedureKey
  }
}

import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { ApplicationError, ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { ReviewPhaseValue } from "@open-base/core/talent/review/domain/values/review-phase.value"
import { ReviewEvaluationPolicyValue } from "@open-base/core/talent/review/domain/values/review-evaluation-policy.value"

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

const goalSchema = z.strictObject({
  id: z.uuid().lowercase(),
  title: z.string().trim().min(1).max(500),
  success_criteria: z.string().trim().min(1).max(3000),
  weight: z.number().int().min(1).max(100),
  section_key: z
    .string()
    .regex(/^[a-z][a-z0-9_-]{0,49}$/)
    .default("mbo"),
})
const assessmentSchema = z.strictObject({
  goal_id: z.uuid(),
  score: z.number().int().min(0).max(100),
  comment: z.string().trim().min(1).max(3000),
})
const selfAssessmentSchema = assessmentSchema.extend({
  actual: z.string().trim().min(1).max(3000),
})
const schema = z.strictObject({
  id: z.uuid().lowercase(),
  cycleId: z.uuid(),
  ownerAccountId: z.uuid(),
  employeeId: z.string().min(1),
  revision: z.number().int().positive(),
  status: z.enum([
    "draft",
    "goals_pending",
    "goals_returned",
    "goals_rejected",
    "goals_approved",
    "evaluation_pending",
    "evaluation_returned",
    "evaluation_rejected",
    "finalized",
    "cancelled",
  ]),
  goals: z.array(goalSchema).max(20),
  evaluationPolicy: policySchema,
  selfAssessments: z.array(selfAssessmentSchema).max(20),
  approval: z
    .strictObject({
      number: z.number().int().positive(),
      proposal_id: z.uuid(),
      case_id: z.uuid(),
      phase: z.enum(["goals", "evaluation"]),
    })
    .nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
type Props = Readonly<z.output<typeof schema>>

/** 確かめる前の内容。評価制度を省くと標準の制度、目標の区分を省くと `mbo` になる。 */
type Fields = Readonly<z.input<typeof schema>>

type Assessment = Readonly<{ goal_id: string; score: number; comment: string }>

/** 評価シートの内容と状態。承認案件の正本はSystemに置く。 */
export class ReviewSheetEntity {
  readonly id
  readonly cycleId
  readonly ownerAccountId
  readonly employeeId
  readonly revision
  readonly status
  readonly goals
  readonly evaluationPolicy
  readonly selfAssessments
  readonly approval
  readonly createdAt
  readonly updatedAt

  private constructor(props: Props) {
    this.id = props.id
    this.cycleId = props.cycleId
    this.ownerAccountId = props.ownerAccountId
    this.employeeId = props.employeeId
    this.revision = props.revision
    this.status = props.status
    this.goals = props.goals
    this.evaluationPolicy = props.evaluationPolicy
    this.selfAssessments = props.selfAssessments
    // 下書きを承認した人はまだいない。差し戻しや改定の前の承認は、前の版の記録だけが指す。
    this.approval = props.status === "draft" ? null : props.approval
    this.createdAt = props.createdAt
    this.updatedAt = props.updatedAt
    Object.freeze(this)
  }

  static restore(input: Fields): ReviewSheetEntity | UnprocessableError {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new UnprocessableError("invalid_sheet")
    }

    const policy = parsed.data.evaluationPolicy
    const refused = policy.validateGoals(parsed.data.goals, false)

    if (refused) {
      return refused
    }

    for (const assessment of parsed.data.selfAssessments) {
      const invalid = policy.validateScore(assessment.score)

      if (invalid) {
        return invalid
      }
    }

    if (!hasUniqueKeys(parsed.data.goals, (goal) => goal.id)) {
      return new UnprocessableError("duplicate_goal")
    }

    parsed.data.goals.forEach(Object.freeze)
    Object.freeze(parsed.data.goals)
    parsed.data.selfAssessments.forEach(Object.freeze)
    Object.freeze(parsed.data.selfAssessments)

    if (parsed.data.approval !== null) {
      Object.freeze(parsed.data.approval)
    }

    return new ReviewSheetEntity(parsed.data)
  }

  static create(
    input: Pick<
      Fields,
      "id" | "cycleId" | "ownerAccountId" | "employeeId" | "goals" | "evaluationPolicy"
    >,
    at: string,
  ) {
    return ReviewSheetEntity.restore({
      ...input,
      revision: 1,
      status: "draft",
      selfAssessments: [],
      approval: null,
      createdAt: at,
      updatedAt: at,
    })
  }

  reviseGoals(goals: Fields["goals"], at: string): ReviewSheetEntity | ApplicationError {
    if (!["draft", "goals_returned", "goals_rejected"].includes(this.status)) {
      return new ConflictError("goals_locked")
    }

    return this.next(
      {
        goals: goals.map((goal) => ({ ...goal, section_key: goal.section_key ?? "mbo" })),
        status: "draft",
        selfAssessments: [],
      },
      at,
    )
  }

  reopenGoals(at: string): ReviewSheetEntity | ApplicationError {
    if (this.status !== "goals_approved") {
      return new ConflictError("goals_amendment_not_allowed")
    }

    return this.next({ status: "draft", selfAssessments: [] }, at)
  }

  selfEvaluate(
    assessments: Fields["selfAssessments"],
    at: string,
  ): ReviewSheetEntity | ApplicationError {
    if (!["goals_approved", "evaluation_returned", "evaluation_rejected"].includes(this.status)) {
      return new ConflictError("self_assessment_locked")
    }

    const refused = this.validateAssessments(assessments)

    if (refused) {
      return refused
    }

    return this.next({ selfAssessments: assessments, status: "goals_approved" }, at)
  }

  submit(phase: ReviewPhaseValue["value"], at: string): ReviewSheetEntity | ApplicationError {
    if (phase === "goals") {
      if (!["draft", "goals_returned", "goals_rejected"].includes(this.status)) {
        return new ConflictError("goals_not_submittable")
      }

      if (this.goals.length === 0) {
        return new UnprocessableError("goal_weights_must_total_100")
      }

      const refused = this.evaluationPolicy.validateGoals(this.goals, true)

      if (refused) {
        return refused
      }
    } else {
      if (!["goals_approved", "evaluation_returned", "evaluation_rejected"].includes(this.status)) {
        return new ConflictError("evaluation_not_submittable")
      }

      const refused = this.validateAssessments(this.selfAssessments)

      if (refused) {
        return refused
      }
    }

    return this.next({ status: phase === "goals" ? "goals_pending" : "evaluation_pending" }, at)
  }

  decide(
    outcome: "pending" | "approved" | "rejected" | "returned",
    at: string,
  ): ReviewSheetEntity | ApplicationError {
    const phase =
      this.status === "goals_pending"
        ? "goals"
        : this.status === "evaluation_pending"
          ? "evaluation"
          : null

    if (phase === null) {
      return new ConflictError("sheet_not_pending")
    }

    const status =
      outcome === "pending"
        ? this.status
        : outcome === "approved"
          ? phase === "goals"
            ? "goals_approved"
            : "finalized"
          : (`${phase}_${outcome}` as Fields["status"])

    return this.next({ status }, at)
  }

  cancel(at: string): ReviewSheetEntity | ApplicationError {
    if (["finalized", "cancelled"].includes(this.status)) {
      return new ConflictError("sheet_closed")
    }

    return this.next({ status: "cancelled" }, at)
  }

  withApproval(approval: Fields["approval"]) {
    return ReviewSheetEntity.restore({
      id: this.id,
      cycleId: this.cycleId,
      ownerAccountId: this.ownerAccountId,
      employeeId: this.employeeId,
      revision: this.revision,
      status: this.status,
      goals: this.goals,
      evaluationPolicy: this.evaluationPolicy,
      selfAssessments: this.selfAssessments,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
      approval,
    })
  }

  /** 評価が全ての目標にあり、点数が尺度にあるかを確かめる。問題が無ければ null。 */
  validateAssessments(assessments: ReadonlyArray<Assessment>): UnprocessableError | null {
    for (const assessment of assessments) {
      if (
        !assessmentSchema.safeParse({
          goal_id: assessment.goal_id,
          score: assessment.score,
          comment: assessment.comment,
        }).success
      ) {
        return new UnprocessableError("invalid_assessment")
      }

      const invalid = this.evaluationPolicy.validateScore(assessment.score)

      if (invalid) {
        return invalid
      }
    }

    const ids = new Set(assessments.map((value) => value.goal_id))

    if (
      ids.size !== assessments.length ||
      ids.size !== this.goals.length ||
      this.goals.some((goal) => !ids.has(goal.id))
    ) {
      return new UnprocessableError("assessments_must_cover_each_goal")
    }

    return null
  }

  summarizeAssessments(assessments: ReadonlyArray<Assessment>) {
    const refused = this.validateAssessments(assessments)

    if (refused) {
      return refused
    }

    return this.evaluationPolicy.summarize(this.goals, assessments)
  }

  private next(change: Partial<Fields>, at: string): ReviewSheetEntity | ApplicationError {
    if (Date.parse(at) < Date.parse(this.updatedAt)) {
      return new ConflictError("clock_moved_backwards")
    }

    return ReviewSheetEntity.restore({
      id: this.id,
      cycleId: this.cycleId,
      ownerAccountId: this.ownerAccountId,
      employeeId: this.employeeId,
      status: this.status,
      goals: this.goals,
      evaluationPolicy: this.evaluationPolicy,
      selfAssessments: this.selfAssessments,
      approval: this.approval,
      createdAt: this.createdAt,
      ...change,
      revision: this.revision + 1,
      updatedAt: at,
    })
  }
}

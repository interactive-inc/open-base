import { ApplicationError, ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { z } from "zod"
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
const sheetSchema = z.strictObject({
  id: z.uuid().lowercase(),
  cycle_id: z.uuid(),
  owner_account_id: z.uuid(),
  employee_id: z.string().min(1),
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
  evaluation_policy: policySchema,
  self_assessments: z.array(selfAssessmentSchema).max(20),
  approval: z
    .strictObject({
      number: z.number().int().positive(),
      proposal_id: z.uuid(),
      case_id: z.uuid(),
      phase: z.enum(["goals", "evaluation"]),
    })
    .nullable(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
})
type ReviewSheetData = z.infer<typeof sheetSchema>
export type ReviewGoal = z.input<typeof goalSchema>
export type ReviewAssessment = z.infer<typeof assessmentSchema>
type ReviewSelfAssessment = z.infer<typeof selfAssessmentSchema>
export type ReviewPhase = "goals" | "evaluation"

type Props = Readonly<{
  id: string
  cycleId: string
  ownerAccountId: string
  employeeId: string
  revision: number
  status:
    | "cancelled"
    | "draft"
    | "goals_pending"
    | "goals_returned"
    | "goals_rejected"
    | "goals_approved"
    | "evaluation_pending"
    | "evaluation_returned"
    | "evaluation_rejected"
    | "finalized"
  goals: {
    id: string
    title: string
    success_criteria: string
    weight: number
    section_key: string
  }[]
  evaluationPolicy: {
    version: 1
    scale: { value: number; label: string }[]
    sections: { key: string; name: string; weight: number }[]
  }
  selfAssessments: { goal_id: string; score: number; comment: string; actual: string }[]
  approval: {
    number: number
    proposal_id: string
    case_id: string
    phase: "goals" | "evaluation"
  } | null
  createdAt: string
  updatedAt: string
}>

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
    this.approval = props.approval
    this.createdAt = props.createdAt
    this.updatedAt = props.updatedAt
    Object.freeze(this)
  }

  static restore(input: unknown): ReviewSheetEntity | UnprocessableError {
    const parsed = sheetSchema.safeParse(input)

    if (!parsed.success) {
      return new UnprocessableError("invalid_sheet")
    }

    const policy = parsed.data.evaluation_policy
    const refused = policy.validateGoals(parsed.data.goals, false)

    if (refused) {
      return refused
    }

    for (const assessment of parsed.data.self_assessments) {
      const invalid = policy.validateScore(assessment.score)

      if (invalid) {
        return invalid
      }
    }

    if (new Set(parsed.data.goals.map((goal) => goal.id)).size !== parsed.data.goals.length) {
      return new UnprocessableError("duplicate_goal")
    }

    parsed.data.goals.forEach(Object.freeze)
    Object.freeze(parsed.data.goals)
    parsed.data.self_assessments.forEach(Object.freeze)
    Object.freeze(parsed.data.self_assessments)

    if (parsed.data.approval !== null) {
      Object.freeze(parsed.data.approval)
    }

    return new ReviewSheetEntity({
      id: parsed.data.id,
      cycleId: parsed.data.cycle_id,
      ownerAccountId: parsed.data.owner_account_id,
      employeeId: parsed.data.employee_id,
      revision: parsed.data.revision,
      status: parsed.data.status,
      goals: parsed.data.goals,
      evaluationPolicy: policy.terms(),
      selfAssessments: parsed.data.self_assessments,
      approval: parsed.data.approval,
      createdAt: parsed.data.created_at,
      updatedAt: parsed.data.updated_at,
    })
  }

  static create(
    input: Pick<ReviewSheetData, "id" | "cycle_id" | "owner_account_id" | "employee_id"> & {
      goals: ReviewGoal[]
      evaluation_policy?: ReviewSheetEntity["evaluationPolicy"]
    },
    at: string,
  ) {
    return ReviewSheetEntity.restore({
      ...input,
      revision: 1,
      status: "draft",
      self_assessments: [],
      approval: null,
      created_at: at,
      updated_at: at,
    })
  }

  reviseGoals(goals: ReviewGoal[], at: string): ReviewSheetEntity | ApplicationError {
    if (!["draft", "goals_returned", "goals_rejected"].includes(this.status)) {
      return new ConflictError("goals_locked")
    }

    return this.next(
      {
        goals: goals.map((goal) => ({ ...goal, section_key: goal.section_key ?? "mbo" })),
        status: "draft",
        self_assessments: [],
      },
      at,
    )
  }

  reopenGoals(at: string): ReviewSheetEntity | ApplicationError {
    if (this.status !== "goals_approved") {
      return new ConflictError("goals_amendment_not_allowed")
    }

    return this.next({ status: "draft", self_assessments: [], approval: null }, at)
  }

  selfEvaluate(
    assessments: ReviewSelfAssessment[],
    at: string,
  ): ReviewSheetEntity | ApplicationError {
    if (!["goals_approved", "evaluation_returned", "evaluation_rejected"].includes(this.status)) {
      return new ConflictError("self_assessment_locked")
    }

    const refused = this.validateAssessments(assessments)

    if (refused) {
      return refused
    }

    return this.next({ self_assessments: assessments, status: "goals_approved" }, at)
  }

  submit(phase: ReviewPhase, at: string): ReviewSheetEntity | ApplicationError {
    if (phase === "goals") {
      if (!["draft", "goals_returned", "goals_rejected"].includes(this.status)) {
        return new ConflictError("goals_not_submittable")
      }

      if (this.goals.length === 0) {
        return new UnprocessableError("goal_weights_must_total_100")
      }

      const policy = ReviewEvaluationPolicyValue.create(this.evaluationPolicy)

      if (policy instanceof ApplicationError) {
        return policy
      }

      const refused = policy.validateGoals(this.goals, true)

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
          : (`${phase}_${outcome}` as ReviewSheetData["status"])

    return this.next({ status }, at)
  }

  cancel(at: string): ReviewSheetEntity | ApplicationError {
    if (["finalized", "cancelled"].includes(this.status)) {
      return new ConflictError("sheet_closed")
    }

    return this.next({ status: "cancelled" }, at)
  }

  withApproval(approval: ReviewSheetData["approval"]) {
    return ReviewSheetEntity.restore({
      id: this.id,
      cycle_id: this.cycleId,
      owner_account_id: this.ownerAccountId,
      employee_id: this.employeeId,
      revision: this.revision,
      status: this.status,
      goals: this.goals,
      evaluation_policy: this.evaluationPolicy,
      self_assessments: this.selfAssessments,
      created_at: this.createdAt,
      updated_at: this.updatedAt,
      approval,
    })
  }

  /** 評価が全ての目標にあり、点数が尺度にあるかを確かめる。問題が無ければ null。 */
  validateAssessments(assessments: ReadonlyArray<ReviewAssessment>): UnprocessableError | null {
    const policy = ReviewEvaluationPolicyValue.create(this.evaluationPolicy)

    if (policy instanceof ApplicationError) {
      return policy
    }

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

      const invalid = policy.validateScore(assessment.score)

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

  summarizeAssessments(assessments: ReadonlyArray<ReviewAssessment>) {
    const refused = this.validateAssessments(assessments)

    if (refused) {
      return refused
    }

    const policy = ReviewEvaluationPolicyValue.create(this.evaluationPolicy)

    if (policy instanceof ApplicationError) {
      return policy
    }

    return policy.summarize(this.goals, assessments)
  }

  private next(change: Partial<ReviewSheetData>, at: string): ReviewSheetEntity | ApplicationError {
    if (Date.parse(at) < Date.parse(this.updatedAt)) {
      return new ConflictError("clock_moved_backwards")
    }

    return ReviewSheetEntity.restore({
      id: this.id,
      cycle_id: this.cycleId,
      owner_account_id: this.ownerAccountId,
      employee_id: this.employeeId,
      status: this.status,
      goals: this.goals,
      evaluation_policy: this.evaluationPolicy,
      self_assessments: this.selfAssessments,
      approval: this.approval,
      created_at: this.createdAt,
      ...change,
      revision: this.revision + 1,
      updated_at: at,
    })
  }
}

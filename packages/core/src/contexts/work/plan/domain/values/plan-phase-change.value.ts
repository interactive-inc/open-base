import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  project_id: string
  parent_id: string | null
  kind: "phase" | "milestone"
  name: string
  description: string
  assignee_id: string | null
  starts_on: string
  ends_on: string
  depends_on: string[]
  progress: "in_progress" | "not_started" | "done"
  action: "register" | "cancel" | "revise"
  reason: string
}>

export class PlanPhaseChangeValue {
  readonly id
  readonly expected_revision
  readonly project_id
  readonly parent_id
  readonly kind
  readonly name
  readonly description
  readonly assignee_id
  readonly starts_on
  readonly ends_on
  readonly depends_on
  readonly progress
  readonly action
  readonly reason

  constructor(props: Props) {
    const value = PlanPhaseChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.project_id = value.project_id
    this.parent_id = value.parent_id
    this.kind = value.kind
    this.name = value.name
    this.description = value.description
    this.assignee_id = value.assignee_id
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.depends_on = value.depends_on
    this.progress = value.progress
    this.action = value.action
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly id = z.uuid().lowercase()

  private static readonly expectedRevision = z.number().int().min(0).max(2147483646)

  private static readonly reason = z.string().trim().min(1).max(1000)

  private static readonly unique = (values: readonly string[]) =>
    new Set(values).size === values.length

  /** 一つの案件に作れる工程と節目の数の上限。取り消したものも数える。 */
  static readonly MAX_PLAN_PHASES = 300

  /** 一つの工程が前に置ける工程の数の上限。 */
  static readonly MAX_PLAN_DEPENDENCIES = 50

  /** 工程の木の深さの上限。親を持たない工程を1段目とする。 */
  static readonly MAX_PLAN_DEPTH = 3

  /**
   * 工程か節目の一つの版。登録（register）、変更（revise）、取消（cancel）を `action` で区別する。
   * 節目は開始日と終了日が同じ一日で、子の工程を持たない。案件、親の工程、種類は登録した後に変えない。
   */
  static readonly planPhaseFieldsSchema = z.strictObject({
    id: PlanPhaseChangeValue.id,
    expected_revision: PlanPhaseChangeValue.expectedRevision,
    /** 工程を置く案件。登録した後は変えない。 */
    project_id: PlanPhaseChangeValue.id,
    /** 親の工程。登録した後は変えない。 */
    parent_id: PlanPhaseChangeValue.id.nullable(),
    kind: z.enum(["phase", "milestone"]),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(3000),
    /** 担当者の従業員。 */
    assignee_id: PlanPhaseChangeValue.id.nullable(),
    /** 予定の開始日。 */
    starts_on: PlanPhaseChangeValue.date,
    /** 予定の終了日。 */
    ends_on: PlanPhaseChangeValue.date,
    /** 前に終える工程。終了から開始への依存だけを持つ。 */
    depends_on: z
      .array(PlanPhaseChangeValue.id)
      .max(PlanPhaseChangeValue.MAX_PLAN_DEPENDENCIES)
      .refine(PlanPhaseChangeValue.unique, "duplicate dependency")
      .default([]),
    progress: z.enum(["not_started", "in_progress", "done"]),
    action: z.enum(["register", "revise", "cancel"]),
    reason: PlanPhaseChangeValue.reason,
  })

  /** 予定の期間は開始日から終了日まで。節目は一日。工程は自分を親にも前の工程にもできない。 */
  static readonly isWellFormedPlanPhase = (
    value: z.infer<typeof PlanPhaseChangeValue.planPhaseFieldsSchema>,
  ) =>
    value.starts_on <= value.ends_on &&
    (value.kind === "phase" || value.starts_on === value.ends_on) &&
    value.parent_id !== value.id &&
    !value.depends_on.includes(value.id)

  static readonly schema = PlanPhaseChangeValue.planPhaseFieldsSchema.refine(
    PlanPhaseChangeValue.isWellFormedPlanPhase,
    "invalid plan phase",
  )
}

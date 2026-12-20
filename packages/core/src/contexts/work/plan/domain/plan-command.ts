import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const id = z.uuid().lowercase()
const expectedRevision = z.number().int().min(0).max(2147483646)
const reason = z.string().trim().min(1).max(1000)
const unique = (values: readonly string[]) => new Set(values).size === values.length

/** 一つの案件に作れる工程と節目の数の上限。取り消したものも数える。 */
export const MAX_PLAN_PHASES = 300
/** 一つの工程が前に置ける工程の数の上限。 */
export const MAX_PLAN_DEPENDENCIES = 50
/** 工程の木の深さの上限。親を持たない工程を1段目とする。 */
export const MAX_PLAN_DEPTH = 3
/** 一日の作業報告に書ける時間の上限（分）。 */
export const MAX_PLAN_REPORT_MINUTES = 1440

/**
 * 工程か節目の一つの版。登録（register）、変更（revise）、取消（cancel）を `action` で区別する。
 * 節目は開始日と終了日が同じ一日で、子の工程を持たない。案件、親の工程、種類は登録した後に変えない。
 */
export const planPhaseFieldsSchema = z.strictObject({
  id,
  expected_revision: expectedRevision,
  /** 工程を置く案件。登録した後は変えない。 */
  project_id: id,
  /** 親の工程。登録した後は変えない。 */
  parent_id: id.nullable(),
  kind: z.enum(["phase", "milestone"]),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(3000),
  /** 担当者の従業員。 */
  assignee_id: id.nullable(),
  /** 予定の開始日。 */
  starts_on: date,
  /** 予定の終了日。 */
  ends_on: date,
  /** 前に終える工程。終了から開始への依存だけを持つ。 */
  depends_on: z
    .array(id)
    .max(MAX_PLAN_DEPENDENCIES)
    .refine(unique, "duplicate dependency")
    .default([]),
  progress: z.enum(["not_started", "in_progress", "done"]),
  action: z.enum(["register", "revise", "cancel"]),
  reason,
})

/** 予定の期間は開始日から終了日まで。節目は一日。工程は自分を親にも前の工程にもできない。 */
export const isWellFormedPlanPhase = (value: z.infer<typeof planPhaseFieldsSchema>) =>
  value.starts_on <= value.ends_on &&
  (value.kind === "phase" || value.starts_on === value.ends_on) &&
  value.parent_id !== value.id &&
  !value.depends_on.includes(value.id)

export const planPhaseCommandSchema = planPhaseFieldsSchema.refine(
  isWellFormedPlanPhase,
  "invalid plan phase",
)
export type PlanPhaseCommand = z.infer<typeof planPhaseCommandSchema>

/**
 * 担当者の日々の作業報告の一つの版。記録（record）、訂正（correct）、取消（void）を `action` で区別する。
 * 工程と報告の日は記録した後に変えない。時間は分の整数で、案件の工数には数えない。
 */
export const planReportCommandSchema = z.strictObject({
  id,
  expected_revision: expectedRevision,
  /** 報告する工程。記録した後は変えない。 */
  phase_id: id,
  /** 作業した日。記録した後は変えない。 */
  reported_on: date,
  /** 作業した時間（分）。勤務時間の記録にも、案件の工数にもしない。 */
  minutes: z.number().int().min(0).max(MAX_PLAN_REPORT_MINUTES),
  /** 作業の内容。 */
  work: z.string().trim().min(1).max(3000),
  /** 課題。無ければ空にする。 */
  issues: z.string().trim().max(3000),
  action: z.enum(["record", "correct", "void"]),
  reason,
})
export type PlanReportCommand = z.infer<typeof planReportCommandSchema>

/**
 * 工程か作業報告を全ての版ごと消す命令。`expected_revision` は読んだ最新の版で、間に版が足されていれば消さない。
 * 消すのは改善のための記録を片付けるためで、消したことは監査に残す。
 */
export const planDeletionCommandSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(1).max(2147483647),
})
export type PlanDeletionCommand = z.infer<typeof planDeletionCommandSchema>

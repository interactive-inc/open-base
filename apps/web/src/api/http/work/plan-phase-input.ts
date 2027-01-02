import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const id = z.uuid().lowercase()

const expectedRevision = z.number().int().min(0).max(2147483646)

const reason = z.string().trim().min(1).max(1000)

const unique = (values: readonly string[]) => new Set(values).size === values.length

/** 一つの工程が前に置ける工程の数の上限。 */
const MAX_PLAN_DEPENDENCIES = 50

/**
 * 工程か節目の一つの版。登録（register）、変更（revise）、取消（cancel）を `action` で区別する。
 * 節目は開始日と終了日が同じ一日で、子の工程を持たない。案件、親の工程、種類は登録した後に変えない。
 */
export const planPhaseInputSchema = z
  .strictObject({
    id: id,
    expected_revision: expectedRevision,
    /** 工程を置く案件。登録した後は変えない。 */
    project_id: id,
    /** 親の工程。登録した後は変えない。 */
    parent_id: id.nullable(),
    kind: z.enum(["phase", "milestone"]),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(3000),
    /** 担当者の従業員。 */
    assignee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    /** 予定の開始日。 */
    starts_on: date,
    /** 予定の終了日。 */
    ends_on: date,
    /** 先行工程。個別に指定しなければ終了から開始、待ち日数はゼロ。 */
    depends_on: z
      .array(id)
      .max(MAX_PLAN_DEPENDENCIES)
      .refine(unique, "duplicate dependency")
      .default([]),
    dependency_rules: z
      .array(
        z.strictObject({
          phase_id: id,
          relation: z.enum(["finish_start", "start_start", "finish_finish", "start_finish"]),
          lag_days: z.number().int().nonnegative().max(3652058),
        }),
      )
      .max(MAX_PLAN_DEPENDENCIES)
      .optional(),
    progress: z.enum(["not_started", "in_progress", "done"]),
    action: z.enum(["register", "revise", "cancel"]),
    reason: reason,
  })
  .refine((value) => PlanPhaseChangeValue.isWellFormed(value), "invalid plan phase")

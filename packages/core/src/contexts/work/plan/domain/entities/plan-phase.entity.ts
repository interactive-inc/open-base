import { z } from "zod"
import {
  MAX_PLAN_DEPTH,
  isWellFormedPlanPhase,
  planPhaseCommandSchema,
  planPhaseFieldsSchema,
  type PlanPhaseCommand,
} from "@open-base/core/work/plan/domain/plan-command"

export const planPhaseSnapshotSchema = planPhaseFieldsSchema
  .extend({
    /** 木の中の段。親を持たない工程は1。登録した後は変えない。 */
    depth: z.number().int().min(1).max(MAX_PLAN_DEPTH),
    status: z.enum(["active", "cancelled"]),
  })
  .refine(isWellFormedPlanPhase, "invalid plan phase")
export type PlanPhaseSnapshot = z.infer<typeof planPhaseSnapshotSchema>

export type PlanPhaseFailure =
  | "plan_phase_revision_conflict"
  | "plan_phase_cancelled"
  | "invalid_plan_phase_transition"
  | "plan_parent_unavailable"
  | "plan_hierarchy_too_deep"

/** 取消で変えてはいけない内容。版の番号、操作、理由、段、状態を除く。 */
const content = (value: PlanPhaseCommand | PlanPhaseSnapshot) => {
  const fields: Record<string, unknown> = { ...value }
  for (const key of ["action", "reason", "expected_revision", "depth", "status"]) delete fields[key]
  return JSON.stringify(
    Object.keys(fields)
      .sort()
      .map((key) => [key, fields[key]]),
  )
}

/**
 * 案件の工程か節目の版。案件、親の工程、種類、段は登録した後に変えない。取り消した工程には版を足さず、取消は内容を
 * 変えない。親は同じ案件の有効な工程に限り、節目は親にならない。
 */
export class PlanPhaseEntity {
  private constructor(
    readonly snapshot: Readonly<PlanPhaseSnapshot>,
    /** 新しく前に置いた工程。同じ案件の有効な工程かを確かめる。 */
    readonly addedDependencies: readonly string[],
    /** 担当者を新しく指定したか。今日在籍しているかを確かめる。 */
    readonly checksAssignee: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: PlanPhaseSnapshot | null,
    input: PlanPhaseCommand,
    parent: PlanPhaseSnapshot | null,
  ): PlanPhaseEntity | PlanPhaseFailure {
    const next = planPhaseCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "plan_phase_revision_conflict"
    if (previous && previous.status !== "active") return "plan_phase_cancelled"
    let depth = 1
    if (!previous) {
      if (next.action !== "register") return "invalid_plan_phase_transition"
      if (next.parent_id !== null) {
        if (
          !parent ||
          parent.id !== next.parent_id ||
          parent.project_id !== next.project_id ||
          parent.status !== "active" ||
          parent.kind !== "phase"
        )
          return "plan_parent_unavailable"
        if (parent.depth >= MAX_PLAN_DEPTH) return "plan_hierarchy_too_deep"
        depth = parent.depth + 1
      }
    } else {
      if (
        previous.id !== next.id ||
        next.action === "register" ||
        previous.project_id !== next.project_id ||
        previous.parent_id !== next.parent_id ||
        previous.kind !== next.kind
      )
        return "invalid_plan_phase_transition"
      if (next.action === "cancel" && content(next) !== content(previous))
        return "invalid_plan_phase_transition"
      depth = previous.depth
    }
    const before = new Set(previous?.depends_on ?? [])
    return new PlanPhaseEntity(
      Object.freeze({
        ...next,
        depth,
        status: next.action === "cancel" ? ("cancelled" as const) : ("active" as const),
      }),
      next.depends_on.filter((phaseId) => !before.has(phaseId)),
      next.action !== "cancel" &&
        next.assignee_id !== null &&
        previous?.assignee_id !== next.assignee_id,
    )
  }
}

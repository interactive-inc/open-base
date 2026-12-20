import { z } from "zod"
import {
  planReportCommandSchema,
  type PlanReportCommand,
} from "@open-base/core/work/plan/domain/plan-command"
import type { PlanPhaseSnapshot } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"

export const planReportSnapshotSchema = planReportCommandSchema.extend({
  /** 工程を置いた案件。記録した後は変えない。 */
  project_id: z.uuid(),
  /** 報告した従業員。記録した後は変えない。 */
  reporter_id: z.uuid(),
  status: z.enum(["recorded", "void"]),
})
export type PlanReportSnapshot = z.infer<typeof planReportSnapshotSchema>

export type PlanReportFailure =
  | "plan_report_revision_conflict"
  | "plan_report_void"
  | "invalid_plan_report_transition"
  | "plan_reporter_required"
  | "plan_reporter_not_assigned"
  | "plan_report_in_future"
  | "plan_phase_cancelled"

export type PlanReportChangeContext = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
  /** 会社の今日の日付。 */
  today: string
  /** 報告する工程の最新の版。訂正で工程を移すときは移す先の工程。 */
  phase: PlanPhaseSnapshot
}>

/**
 * 担当者の日々の作業報告の版。記録は工程の今の担当者が、今日までの日について行う。訂正と取消は報告した本人だけが行い、
 * 報告の日は変えない。訂正は報告を同じ案件の別の工程へ移せ、移す先は本人が今担当する有効な工程に限る。取り消した報告
 * には版を足さず、取消は工程も内容も変えない。
 */
export class PlanReportEntity {
  private constructor(readonly snapshot: Readonly<PlanReportSnapshot>) {
    Object.freeze(this)
  }

  static change(
    previous: PlanReportSnapshot | null,
    input: PlanReportCommand,
    context: PlanReportChangeContext,
  ): PlanReportEntity | PlanReportFailure {
    const next = planReportCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "plan_report_revision_conflict"
    if (!previous) {
      if (next.action !== "record") return "invalid_plan_report_transition"
      if (context.phase.id !== next.phase_id) return "invalid_plan_report_transition"
      if (context.phase.status !== "active") return "plan_phase_cancelled"
      if (context.phase.assignee_id !== context.employeeId) return "plan_reporter_not_assigned"
      if (next.reported_on > context.today) return "plan_report_in_future"
    } else {
      if (previous.reporter_id !== context.employeeId) return "plan_reporter_required"
      if (previous.status !== "recorded") return "plan_report_void"
      if (
        previous.id !== next.id ||
        next.action === "record" ||
        previous.reported_on !== next.reported_on
      )
        return "invalid_plan_report_transition"
      if (
        next.action === "void" &&
        (previous.phase_id !== next.phase_id ||
          previous.minutes !== next.minutes ||
          previous.work !== next.work ||
          previous.issues !== next.issues)
      )
        return "invalid_plan_report_transition"
      if (previous.phase_id !== next.phase_id) {
        if (context.phase.id !== next.phase_id || context.phase.project_id !== previous.project_id)
          return "invalid_plan_report_transition"
        if (context.phase.status !== "active") return "plan_phase_cancelled"
        if (context.phase.assignee_id !== context.employeeId) return "plan_reporter_not_assigned"
      }
    }
    return new PlanReportEntity(
      Object.freeze({
        ...next,
        project_id: previous?.project_id ?? context.phase.project_id,
        reporter_id: previous?.reporter_id ?? context.employeeId,
        status: next.action === "void" ? ("void" as const) : ("recorded" as const),
      }),
    )
  }
}

import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanReportChangeValue } from "@open-base/core/work/plan/domain/values/plan-report-change.value"
import { z } from "zod"
import type { PlanPhaseSnapshot } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"

export const planReportSnapshotSchema = PlanReportChangeValue.schema.extend({
  /** 工程を置いた案件。記録した後は変えない。 */
  project_id: z.uuid(),
  /** 報告した従業員。記録した後は変えない。 */
  reporter_id: z.uuid(),
  status: z.enum(["recorded", "void"]),
})
export type PlanReportSnapshot = z.infer<typeof planReportSnapshotSchema>

type PlanReportChangeContext = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
  /** 会社の今日の日付。 */
  today: string
  /** 報告する工程の最新の版。訂正で工程を移すときは移す先の工程。 */
  phase: PlanPhaseSnapshot
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  phaseId: string
  reportedOn: string
  minutes: number
  work: string
  issues: string
  action: "void" | "record" | "correct"
  reason: string
  projectId: string
  reporterId: string
  status: "void" | "recorded"
}>

/**
 * 担当者の日々の作業報告の版。記録は工程の今の担当者が、今日までの日について行う。訂正と取消は報告した本人だけが行い、
 * 報告の日は変えない。訂正は報告を同じ案件の別の工程へ移せ、移す先は本人が今担当する有効な工程に限る。取り消した報告
 * には版を足さず、取消は工程も内容も変えない。
 */
export class PlanReportEntity {
  readonly id
  readonly baseRevision
  readonly phaseId
  readonly reportedOn
  readonly minutes
  readonly work
  readonly issues
  readonly action
  readonly reason
  readonly projectId
  readonly reporterId
  readonly status

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.phaseId = props.phaseId
    this.reportedOn = props.reportedOn
    this.minutes = props.minutes
    this.work = props.work
    this.issues = props.issues
    this.action = props.action
    this.reason = props.reason
    this.projectId = props.projectId
    this.reporterId = props.reporterId
    this.status = props.status
    Object.freeze(this)
  }

  static change(
    previous: PlanReportSnapshot | null,
    input: PlanReportChangeValue,
    context: PlanReportChangeContext,
  ): PlanReportEntity | ApplicationError {
    const next = new PlanReportChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("plan_report_revision_conflict")
    }

    if (!previous) {
      if (next.action !== "record") {
        return new ConflictError("invalid_plan_report_transition")
      }

      if (context.phase.id !== next.phase_id) {
        return new ConflictError("invalid_plan_report_transition")
      }

      if (context.phase.status !== "active") {
        return new ConflictError("plan_phase_cancelled")
      }

      if (context.phase.assignee_id !== context.employeeId) {
        return new ConflictError("plan_reporter_not_assigned")
      }

      if (next.reported_on > context.today) {
        return new ConflictError("plan_report_in_future")
      }
    } else {
      if (previous.reporter_id !== context.employeeId) {
        return new ConflictError("plan_reporter_required")
      }

      if (previous.status !== "recorded") {
        return new ConflictError("plan_report_void")
      }

      if (
        previous.id !== next.id ||
        next.action === "record" ||
        previous.reported_on !== next.reported_on
      ) {
        return new ConflictError("invalid_plan_report_transition")
      }

      if (
        next.action === "void" &&
        (previous.phase_id !== next.phase_id ||
          previous.minutes !== next.minutes ||
          previous.work !== next.work ||
          previous.issues !== next.issues)
      ) {
        return new ConflictError("invalid_plan_report_transition")
      }

      if (previous.phase_id !== next.phase_id) {
        if (
          context.phase.id !== next.phase_id ||
          context.phase.project_id !== previous.project_id
        ) {
          return new ConflictError("invalid_plan_report_transition")
        }

        if (context.phase.status !== "active") {
          return new ConflictError("plan_phase_cancelled")
        }

        if (context.phase.assignee_id !== context.employeeId) {
          return new ConflictError("plan_reporter_not_assigned")
        }
      }
    }

    return new PlanReportEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      phaseId: next.phase_id,
      reportedOn: next.reported_on,
      minutes: next.minutes,
      work: next.work,
      issues: next.issues,
      action: next.action,
      reason: next.reason,
      projectId: previous?.project_id ?? context.phase.project_id,
      reporterId: previous?.reporter_id ?? context.employeeId,
      status: next.action === "void" ? ("void" as const) : ("recorded" as const),
    })
  }
}

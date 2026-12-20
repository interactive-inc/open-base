import {
  planReportCommandSchema,
  type PlanReportCommand,
} from "@open-base/core/work/plan/domain/plan-command"
import { PlanReportEntity } from "@open-base/core/work/plan/domain/entities/plan-report.entity"
import type { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import type { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"

type Context = Readonly<{
  reports: Pick<PlanReportRepository, "load" | "hasRecorded" | "save">
  phases: Pick<PlanPhaseRepository, "latest" | "requireAssigned">
}>

/** 合成側が記録する人と案件の公開操作から用意する。 */
export type PlanReportPreparation = Readonly<{
  /** 記録する人の従業員。 */
  employeeId: string
  /** 会社の今日の日付。 */
  today: string
  /** 案件が予定か進行中か。 */
  isOpenProject: (projectId: string) => Promise<boolean>
  /** 案件が予定か進行中であることを、保存と同じバッチで確かめる文。 */
  requireOpenProject: (projectId: string) => D1PreparedStatement
}>

/**
 * 作業報告の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。記録は工程の今の担当者が今日まで
 * の日について、同じ工程と日に一件だけ行う。訂正と取消は報告した本人だけが行う。訂正で別の工程へ移すときは、記録と同じく
 * 移す先の担当と同じ日の重複を確かめる。案件は予定か進行中に限り、担当と案件の状態を保存と同じバッチで確かめる。報告の
 * 時間は案件の工数に足さない。
 */
export async function savePlanReport(
  c: Context,
  input: PlanReportCommand,
  key: string,
  preparation: PlanReportPreparation,
) {
  const command = planReportCommandSchema.parse(input)
  const { replay, latest } = await c.reports.load(command.id, key, preparation.employeeId)
  if (replay) {
    const {
      project_id: _project,
      reporter_id: _reporter,
      status: _status,
      ...stored
    } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  if (command.expected_revision > 0 && !latest) return "plan_report_revision_conflict"
  const phase = await c.phases.latest(command.phase_id)
  if (!phase) return "plan_phase_unavailable"
  const report = PlanReportEntity.change(latest, command, {
    employeeId: preparation.employeeId,
    today: preparation.today,
    phase: phase.snapshot,
  })
  if (typeof report === "string") return report
  const projectId = report.snapshot.project_id
  if (!(await preparation.isOpenProject(projectId))) return "plan_project_unavailable"
  const references = [preparation.requireOpenProject(projectId)]
  if (!latest || latest.phase_id !== command.phase_id) {
    if (await c.reports.hasRecorded(command.phase_id, preparation.employeeId, command.reported_on))
      return "plan_report_duplicate"
    references.push(c.phases.requireAssigned(command.phase_id, preparation.employeeId))
  }
  const result = await c.reports.save(report, key, references)
  if (result === "reference_unavailable") return "plan_report_reference_changed"
  if (result === "catalog_write_conflict") return "plan_write_conflict"
  return result
}

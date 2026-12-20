import {
  planDeletionCommandSchema,
  type PlanDeletionCommand,
} from "@open-base/core/work/plan/domain/plan-command"
import type { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"

type Context = Readonly<{ reports: Pick<PlanReportRepository, "latest" | "delete"> }>

/** 合成側が記録する人と案件の公開操作から用意する。 */
export type PlanReportDeletionPreparation = Readonly<{
  /** 消す人の従業員。 */
  employeeId: string
  /** 案件が予定か進行中か。 */
  isOpenProject: (projectId: string) => Promise<boolean>
  /** 案件が予定か進行中であることを、削除と同じバッチで確かめる文。 */
  requireOpenProject: (projectId: string) => D1PreparedStatement
}>

/**
 * 作業報告を全ての版ごと消す。消せるのは報告した本人だけで、他の人の報告は無いものとして扱う。取り消した報告も消せる。
 * 読んだ最新の版を前提にし、案件は予定か進行中に限り、削除と同じバッチで確かめる。消したことは監査に残す。
 */
export async function deletePlanReport(
  c: Context,
  input: PlanDeletionCommand,
  preparation: PlanReportDeletionPreparation,
) {
  const command = planDeletionCommandSchema.parse(input)
  const report = await c.reports.latest(command.id, preparation.employeeId)
  if (!report) return "plan_report_unavailable"
  if (report.revision !== command.expected_revision) return "plan_report_revision_conflict"
  const projectId = report.snapshot.project_id
  if (!(await preparation.isOpenProject(projectId))) return "plan_project_unavailable"
  const result = await c.reports.delete(report, [preparation.requireOpenProject(projectId)])
  if (result === "reference_unavailable") return "plan_write_conflict"
  return result
}

import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PlanReportRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-report.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"

type Deps = Readonly<{
  reportsRepository: PlanReportRepository

  /** 合成側が記録する人と案件の公開操作から用意する。 */

  /** 消す人の従業員。 */
  employeeId: string
  /** 案件が予定か進行中か。 */
  isOpenProject: (projectId: string) => Promise<boolean>
  /** 案件が予定か進行中であることを、削除と同じバッチで確かめる文。 */
  requireOpenProject: (projectId: string) => WriteEffect
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 作業報告を全ての版ごと消す。消せるのは報告した本人だけで、他の人の報告は無いものとして扱う。取り消した報告も消せる。
 * 読んだ最新の版を前提にし、案件は予定か進行中に限り、削除と同じバッチで確かめる。消したことは監査に残す。
 */
export class DeletePlanReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)
    const report = await this.deps.reportsRepository.latest(command.id, this.deps.employeeId)
    if (!report) return new NotFoundError("plan_report_unavailable")
    if (report.revision !== command.expected_revision)
      return new ConflictError("plan_report_revision_conflict")
    const projectId = report.snapshot.project_id
    if (!(await this.deps.isOpenProject(projectId)))
      return new ConflictError("plan_project_unavailable")
    const result = await this.deps.reportsRepository.delete(report, [
      this.deps.requireOpenProject(projectId),
    ])
    if (result instanceof ApplicationError && result.code === "reference_unavailable")
      return new ConflictError("plan_write_conflict", undefined, { cause: result })
    return result
  }
}

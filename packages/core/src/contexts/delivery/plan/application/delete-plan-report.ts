import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PlanReportRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-report.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{ reportsRepository: PlanReportRepository }>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 作業報告を全ての版ごと消す。取り消した報告も、締めた案件の報告も、報告した人でなくても消せる。読んだ最新の版を前提にする。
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
    const report = await this.deps.reportsRepository.latest(command.id)

    if (!report) {
      return new NotFoundError("plan_report_not_found")
    }

    if (report.revision !== command.expected_revision) {
      return new ConflictError("plan_report_revision_conflict")
    }

    const result = await this.deps.reportsRepository.delete(report)

    if (result instanceof ApplicationError && result.code === "reference_unavailable") {
      return new ConflictError("plan_write_conflict", undefined, { cause: result })
    }

    return result
  }
}

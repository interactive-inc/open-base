import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  activityRepository: ActivityRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 営業活動を全ての版ごと消す。活動は危険度の低い記録なので、取り消した活動も誤って記録した活動も消せる。他の記録から
 * 指されることは無い。読んだ最新の版を前提にする。再送は無い活動として返す。
 */
export class DeleteActivity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.activityRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("activity_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("activity_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}

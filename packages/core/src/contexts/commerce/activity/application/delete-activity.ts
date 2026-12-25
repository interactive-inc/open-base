import type { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  activityRepository: ActivityRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/** 活動を消す。他の記録から指されることは無い。読んだ番号を前提にし、再送は無い活動として返す。 */
export class DeleteActivity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    return this.deps.activityRepository.delete(new RevisionToDelete(props))
  }
}

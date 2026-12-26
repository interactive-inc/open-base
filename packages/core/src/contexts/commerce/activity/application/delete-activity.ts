import type { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  activityRepository: ActivityRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** ファイルが付いているか。付ける側は別の業務なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/** 活動を消す。ファイルが付いた活動は消さない。読んだ番号を前提にし、再送は無い活動として返す。 */
export class DeleteActivity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (props.isReferenced) {
      return new ConflictError("activity_referenced")
    }

    return this.deps.activityRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
    )
  }
}

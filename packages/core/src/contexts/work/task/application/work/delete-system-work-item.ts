import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

type Deps = Readonly<{
  systemWorkItemRepository: SystemWorkItemRepository
}>

type Props = Readonly<{
  id: string
  expectedRevision: number
  authorization: SystemWorkAuthorization
}>

/**
 * 成果を承認していない作業を全ての版ごと消す。作業に関わる人なら、責任者でなくても消せる。成果を承認した作業は承認の記録を
 * 残すため消さず、後の作業が前の版として指す作業も消さない。読んだ最新の版を前提にする。再送は無い作業として返す。
 */
export class DeleteSystemWorkItem {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const current = await this.deps.systemWorkItemRepository.findCurrent(
      props.authorization,
      props.id,
    )

    if (current instanceof Error) {
      return current
    }

    if (current === null) {
      return new SystemWorkItemError("not_found")
    }

    if (!current.isDeletable) {
      return new SystemWorkItemError("approved")
    }

    if (current.revision !== props.expectedRevision) {
      return new SystemWorkItemError("conflict")
    }

    const deleted = await this.deps.systemWorkItemRepository.delete(props.authorization, current)

    if (deleted instanceof Error) {
      return deleted
    }

    return { id: current.id, deleted_revisions: current.revision }
  }
}

import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  targetSnapshotRepository: TargetSnapshotRepository
}>

type Props = Readonly<{
  readonly id: string
  readonly expected_revision: number
  employeeId: string
}>

/**
 * 見込みの写しを消す。写しは一度だけ記録するので版は一つで、`expected_revision` は 1 になる。消せるのは写した目標の
 * 最新の版の登録した人か今の責任者で、他の人の写しは無い写しとして扱う。消したことは監査に残す。再送は無い写しとして
 * 返す。
 */
export class DeleteTargetSnapshot {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.targetSnapshotRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
      props.employeeId,
    )
    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable")
      return new NotFoundError("target_snapshot_unavailable", undefined, { cause: result })
    if (result instanceof ApplicationError)
      return new ConflictError("target_snapshot_revision_conflict", undefined, { cause: result })
    return result
  }
}

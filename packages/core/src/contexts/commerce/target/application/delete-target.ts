import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import type { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  targetRepository: TargetRepository
  targetSnapshotRepository: TargetSnapshotRepository
}>

type Props = Readonly<{
  readonly id: string
  readonly expected_revision: number
  employeeId: string
}>

/**
 * 営業目標を全ての版ごと消す。目標は危険度の低い記録なので、取り消した目標も誤って登録した目標も消せ、同じ対象と期間に
 * 目標を登録し直せる。見込みの写しはその目標にしか意味を持たないので同じバッチで消す。消せるのは最新の版の登録した人か
 * 今の責任者で、他の人の目標は無い目標として扱う。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い目標と
 * して返す。
 */
export class DeleteTarget {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })
    const result = await this.deps.targetRepository.delete(command, props.employeeId, [
      this.deps.targetSnapshotRepository.prepareDeleteForTarget(command.id),
    ])
    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable")
      return new NotFoundError("target_unavailable", undefined, { cause: result })
    if (result instanceof ApplicationError)
      return new ConflictError("target_revision_conflict", undefined, { cause: result })
    return result
  }
}

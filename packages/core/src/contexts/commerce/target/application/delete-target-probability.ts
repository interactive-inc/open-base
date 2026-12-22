import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  targetProbabilityRepository: TargetProbabilityRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 期間の確度を全ての版ごと消す。消した期間には確度を定義し直せる。見込みの写しが計算に使った確度は消さず、写しを先に
 * 消すまで断る。読んだ最新の版を前提にする。再送は無い確度として返す。
 */
export class DeleteTargetProbability {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.targetProbabilityRepository.delete(new RevisionToDelete(props))

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("target_probability_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_revision_conflict") {
      return new ConflictError("target_probability_revision_conflict", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("target_probability_referenced", undefined, { cause: result })
    }

    return result
  }
}

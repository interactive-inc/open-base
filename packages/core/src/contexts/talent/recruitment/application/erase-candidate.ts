import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ErasureChangeValue } from "@open-base/core/talent/recruitment/domain/values/erasure-change.value"
import type { CandidateErasureRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/candidate-erasure.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CandidateErasureEntity } from "@open-base/core/talent/recruitment/domain/entities/candidate-erasure.entity"

type Deps = Readonly<{
  candidateErasureRepository: CandidateErasureRepository
}>

type Props = Readonly<{
  candidate_id: string
  basis: "retention_expired" | "candidate_request"
  key: string
  today: string
}>

/**
 * 候補者の情報を消去する。同じ冪等キーの再送は記録済みの消去を返し、内容が違えば拒否する。
 * 消去済みの候補者を別の依頼で消そうとしたら、消去済みとして返す。
 */
export class EraseCandidate {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.candidateErasureRepository.load(props.candidate_id, props.key)

    if (loaded.replay) {
      return loaded.replay.candidate_id === props.candidate_id &&
        loaded.replay.basis === props.basis
        ? loaded.replay
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.erased) {
      return new ConflictError("recruitment_candidate_erased")
    }

    const erasure = CandidateErasureEntity.plan(
      new ErasureChangeValue({ candidate_id: props.candidate_id, basis: props.basis }),
      loaded.targets,
      props.today,
    )

    if (erasure instanceof ApplicationError) {
      return erasure
    }

    return this.deps.candidateErasureRepository.save(erasure, props.key)
  }
}

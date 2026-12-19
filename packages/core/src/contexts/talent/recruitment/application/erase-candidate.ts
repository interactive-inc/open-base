import {
  erasureCommandSchema,
  type ErasureCommand,
} from "@open-base/core/talent/recruitment/domain/erasure-command"
import { CandidateErasureEntity } from "@open-base/core/talent/recruitment/domain/entities/candidate-erasure.entity"
import type { CandidateErasureRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/candidate-erasure.repository"

type Context = Readonly<{
  repository: Pick<CandidateErasureRepository, "load" | "save">
  /** 会社の営業日。期限による消去はこの日までに期限が来ていることを求める。 */
  today: string
}>

/**
 * 候補者の情報を消去する。同じ冪等キーの再送は記録済みの消去を返し、内容が違えば拒否する。
 * 消去済みの候補者を別の依頼で消そうとしたら、消去済みとして返す。
 */
export async function eraseCandidate(c: Context, input: ErasureCommand, key: string) {
  const command = erasureCommandSchema.parse(input)
  const { replay, erased, targets } = await c.repository.load(command.candidate_id, key)
  if (replay)
    return replay.candidate_id === command.candidate_id && replay.basis === command.basis
      ? replay
      : "idempotency_key_reused"
  if (erased) return "recruitment_candidate_erased"
  const erasure = CandidateErasureEntity.plan(command, targets, c.today)
  if (typeof erasure === "string") return erasure
  return c.repository.save(erasure, key)
}

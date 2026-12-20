import {
  targetProbabilityCommandSchema,
  type TargetProbabilityCommand,
} from "@open-base/core/commerce/target/domain/target-command"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"

type Context = Readonly<{ probabilities: Pick<TargetProbabilityRepository, "load" | "save"> }>

/**
 * 期間の確度の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同じ期間の二つ目の確度は
 * データベースが拒否する。
 */
export async function saveTargetProbability(
  c: Context,
  input: TargetProbabilityCommand,
  key: string,
) {
  const command = targetProbabilityCommandSchema.parse(input)
  const { replay, latest } = await c.probabilities.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.record) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const probability = TargetProbabilityEntity.change(latest, command)
  if (typeof probability === "string") return probability
  return c.probabilities.save(probability, key)
}

import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"

type Deps = Readonly<{
  targetProbabilityRepository: TargetProbabilityRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  starts_on: string
  ends_on: string
  rates: { lead: number; qualified: number; negotiating: number }
  action: "revise" | "define"
  reason?: string | undefined
  key: string
}>

/**
 * 期間の確度の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。同じ期間の二つ目の確度は
 * データベースが拒否する。
 */
export class RecordTargetProbability {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new TargetProbabilityChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      rates: props.rates,
      action: props.action,
      reason: props.reason,
    })

    const loaded = await this.deps.targetProbabilityRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const probability = loaded.latest
      ? loaded.latest.change(command)
      : TargetProbabilityEntity.open(command)

    if (probability instanceof ApplicationError) {
      return probability
    }

    return this.deps.targetProbabilityRepository.save(probability, props.key)
  }
}

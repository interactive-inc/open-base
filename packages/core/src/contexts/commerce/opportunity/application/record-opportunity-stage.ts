import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpportunityStageEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity-stage.entity"
import { OpportunityStageChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-stage-change.value"

type Deps = Readonly<{
  opportunityStageRepository: OpportunityStageRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  outcome: "open" | "won" | "lost"
  probability: number
  position: number
  status: "active" | "inactive"
  reason?: string | undefined
  key: string
}>

/** 商談の段階の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。 */
export class RecordOpportunityStage {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new OpportunityStageChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      outcome: props.outcome,
      probability: props.probability,
      position: props.position,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.opportunityStageRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const stage = loaded.latest
      ? loaded.latest.change(command)
      : OpportunityStageEntity.open(command)

    if (stage instanceof ApplicationError) {
      return stage
    }

    return this.deps.opportunityStageRepository.save(stage, props.key)
  }
}

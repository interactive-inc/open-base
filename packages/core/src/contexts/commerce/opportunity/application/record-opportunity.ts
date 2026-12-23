import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"

type Deps = Readonly<{
  opportunityRepository: OpportunityRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  customer_id: string | null
  stage: "cancelled" | "lead" | "qualified" | "negotiating" | "lost"
  expected_close_on: string | null
  amount_yen?: number | null | undefined
  loss_reason?: string | undefined
  reason?: string | undefined
  key: string
  /** 取引先が利用中で、今日、顧客の役割が有効か。取引先が無ければ使わない。 */
  isCustomerActive: boolean
}>

/**
 * 商談の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。取引先が利用中かは、取引先を
 * 決めるときと、商談化か交渉に進めるときに確かめる。
 */
export class RecordOpportunity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new OpportunityChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      customer_id: props.customer_id,
      stage: props.stage,
      expected_close_on: props.expected_close_on,
      amount_yen: props.amount_yen ?? null,
      loss_reason: props.loss_reason,
      reason: props.reason,
    })

    const loaded = await this.deps.opportunityRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("opportunity_revision_conflict")
    }

    const opportunity = loaded.latest
      ? loaded.latest.change(command)
      : OpportunityEntity.open(command)

    if (opportunity instanceof ApplicationError) {
      return opportunity
    }

    if (command.needsActiveCustomer(loaded.latest?.version ?? null) && !props.isCustomerActive) {
      return new ConflictError("opportunity_customer_unavailable")
    }

    return this.deps.opportunityRepository.save(opportunity, props.key)
  }
}

import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"

type Deps = Readonly<{
  opportunityRepository: OpportunityRepository
  isPartyActive: IsPartyActive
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
  today: string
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
    const change = new OpportunityChangeValue({
      ...omitKeys(props, ["key", "today"]),
      amount_yen: props.amount_yen ?? null,
    })

    const loaded = await this.deps.opportunityRepository.load(props.id, props.key)

    if (loaded.replay) {
      return OpportunityEntity.isSame(new OpportunityChangeValue(loaded.replay), change)
        ? { id: loaded.replay.id, revision: loaded.replay.expected_revision + 1 }
        : new ConflictError("idempotency_key_reused")
    }

    const latestRevision = loaded.latest ? loaded.latest.expected_revision + 1 : 0

    if (latestRevision !== props.expected_revision) {
      return new ConflictError("opportunity_revision_conflict")
    }

    const opportunity = OpportunityEntity.change(loaded.latest, change)

    if (!opportunity) {
      return new ConflictError("invalid_opportunity_transition")
    }

    if (
      opportunity.checkCustomer &&
      !(await this.deps.isPartyActive.execute({
        id: opportunity.checkCustomer,
        role: "customer",
        date: props.today,
      }))
    ) {
      return new ConflictError("opportunity_customer_unavailable")
    }

    return this.deps.opportunityRepository.save(opportunity, props.key)
  }
}

import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"

type Deps = Readonly<{
  prepareReference: (id: string) => WriteEffect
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
}>

export class RecordOpportunity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const previous = await this.deps.opportunityRepository.load(props.id, props.expected_revision)

    if (!previous && props.expected_revision !== 0) {
      return new ConflictError("opportunity_revision_conflict")
    }

    const entity = OpportunityEntity.change(previous, {
      ...omitKeys(props, ["key"]),
      amount_yen: props.amount_yen ?? null,
    })

    if (!entity) {
      return new ConflictError("invalid_opportunity_transition")
    }

    return this.deps.opportunityRepository.save(
      entity,
      props.key,
      entity.checkCustomer ? [this.deps.prepareReference(entity.checkCustomer)] : [],
    )
  }
}

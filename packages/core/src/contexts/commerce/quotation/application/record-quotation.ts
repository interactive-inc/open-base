import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"

type Deps = Readonly<{
  prepareReference: (quote: Omit<Props, "key">) => WriteEffect[]
  quotationRepository: QuotationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  opportunity_id: string
  customer_id: string
  customer_revision: number
  customer_name: string
  currency: string
  valid_through: string
  lines: {
    offering_id: string
    offering_revision: number
    offering_name: string
    quantity: number
    unit_minor: number
    discount_minor: number
  }[]
  total_minor: number
  terms: string
  status: "draft" | "submitted" | "withdrawn"
  reason: string
  key: string
}>

export class RecordQuotation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const previous = await this.deps.quotationRepository.load(props.id, props.expected_revision)

    if (!previous && props.expected_revision !== 0) {
      return new ConflictError("quotation_revision_conflict")
    }

    const entity = QuotationEntity.change(previous, omitKeys(props, ["key"]))

    if (!entity) {
      return new ConflictError("invalid_quotation_transition")
    }

    return this.deps.quotationRepository.save(
      entity,
      props.key,
      entity.status === "withdrawn" ? [] : this.deps.prepareReference(props),
    )
  }
}

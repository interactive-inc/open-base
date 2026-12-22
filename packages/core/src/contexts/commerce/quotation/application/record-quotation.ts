import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { QuotationReferences } from "@open-base/core/commerce/quotation/interface/ports/quotation-references"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"

type Deps = Readonly<{
  quotationRepository: QuotationRepository
  references: QuotationReferences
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
  today: string
}>

export class RecordQuotation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "today"])
    const loaded = await this.deps.quotationRepository.load(props.id, props.key)

    if (loaded.replay) {
      return QuotationEntity.isSame(loaded.replay, change)
        ? { id: loaded.replay.id, revision: loaded.replay.expected_revision + 1 }
        : new ConflictError("idempotency_key_reused")
    }

    const latestRevision = loaded.latest ? loaded.latest.expected_revision + 1 : 0

    if (latestRevision !== props.expected_revision) {
      return new ConflictError("quotation_revision_conflict")
    }

    const quotation = QuotationEntity.change(loaded.latest, change)

    if (!quotation) {
      return new ConflictError("invalid_quotation_transition")
    }

    if (quotation.status === "withdrawn") {
      return this.deps.quotationRepository.save(quotation, props.key)
    }

    if (quotation.validThrough < props.today) {
      return new ConflictError("quotation_expired")
    }

    const isCustomerCurrent = await this.deps.references.isCustomerCurrent({
      id: quotation.customerId,
      revision: quotation.customerRevision,
      name: quotation.customerName,
    })

    if (!isCustomerCurrent) {
      return new ConflictError("quotation_customer_outdated")
    }

    if (!(await this.deps.references.areOfferingsCurrent(quotation.lines))) {
      return new ConflictError("quotation_offering_outdated")
    }

    const isOpportunityQualified = await this.deps.references.isOpportunityQualified(
      quotation.opportunityId,
      quotation.customerId,
    )

    if (!isOpportunityQualified) {
      return new ConflictError("quotation_opportunity_not_qualified")
    }

    return this.deps.quotationRepository.save(quotation, props.key)
  }
}

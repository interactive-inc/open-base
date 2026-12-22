import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AreOfferingsCurrent } from "@open-base/core/catalog/offering/interface/queries/are-offerings-current"
import type { IsOpportunityQualified } from "@open-base/core/commerce/opportunity/interface/queries/is-opportunity-qualified"
import type { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import type { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"

type Deps = Readonly<{
  quotationRepository: QuotationRepository
  isPartyActive: IsPartyActive
  isCustomerVersionCurrent: IsCustomerVersionCurrent
  areOfferingsCurrent: AreOfferingsCurrent
  isOpportunityQualified: IsOpportunityQualified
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

    const isCustomerActive = await this.deps.isPartyActive.execute({
      id: quotation.customerId,
      role: "customer",
      date: props.today,
    })

    if (!isCustomerActive) {
      return new ConflictError("quotation_customer_inactive")
    }

    const isCustomerCurrent = await this.deps.isCustomerVersionCurrent.execute({
      id: quotation.customerId,
      revision: quotation.customerRevision,
      name: quotation.customerName,
    })

    if (!isCustomerCurrent) {
      return new ConflictError("quotation_customer_outdated")
    }

    const areOfferingsCurrent = await this.deps.areOfferingsCurrent.execute({
      items: quotation.lines,
      date: props.today,
    })

    if (!areOfferingsCurrent) {
      return new ConflictError("quotation_offering_outdated")
    }

    const isOpportunityQualified = await this.deps.isOpportunityQualified.execute({
      id: quotation.opportunityId,
      customer: quotation.customerId,
    })

    if (!isOpportunityQualified) {
      return new ConflictError("quotation_opportunity_not_qualified")
    }

    return this.deps.quotationRepository.save(quotation, props.key)
  }
}

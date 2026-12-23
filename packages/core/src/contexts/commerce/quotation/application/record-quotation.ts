import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"

type Deps = Readonly<{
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
  today: string
  /** 取引先が利用中で、顧客の役割が今日有効か。取り下げでは以下の四つを使わない。 */
  isCustomerActive: boolean
  /** 取引先の名前と版が最新か。 */
  isCustomerCurrent: boolean
  /** 全ての明細の品名と版が最新で、今日提供しているか。 */
  areOfferingsCurrent: boolean
  /** 商談が取引先のもので、見積を出せる段階か。 */
  isOpportunityQualified: boolean
}>

export class RecordQuotation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, [
      "key",
      "today",
      "isCustomerActive",
      "isCustomerCurrent",
      "areOfferingsCurrent",
      "isOpportunityQualified",
    ])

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

    if (!props.isCustomerActive) {
      return new ConflictError("quotation_customer_inactive")
    }

    if (!props.isCustomerCurrent) {
      return new ConflictError("quotation_customer_outdated")
    }

    if (!props.areOfferingsCurrent) {
      return new ConflictError("quotation_offering_outdated")
    }

    if (!props.isOpportunityQualified) {
      return new ConflictError("quotation_opportunity_not_qualified")
    }

    return this.deps.quotationRepository.save(quotation, props.key)
  }
}

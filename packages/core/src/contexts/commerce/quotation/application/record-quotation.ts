import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { QuotationRepository } from "@open-base/core/commerce/quotation/infrastructure/repositories/quotation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"

type Deps = Readonly<{
  quotationRepository: QuotationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  /** 会社が見積書に付ける番号。付けないなら省く。 */
  number?: string | undefined
  opportunity_id: string
  customer_id: string
  customer_revision: number
  customer_name: string
  /** 宛先の、社外の人物。 */
  recipient_person_id?: string | undefined
  currency: string
  /** 使った価格表。標準価格を使ったなら省く。 */
  price_list_id?: string | undefined
  /** 見積書に書く日付。 */
  issued_on?: string | undefined
  valid_through: string
  /** 見積もった内容の契約の期間。月の数。 */
  term_months?: number | undefined
  lines: {
    offering_id: string
    offering_revision: number
    offering_name: string
    plan_id?: string | undefined
    quantity: number
    /** 商品の料金から写した、値引きの前の単価。承認する人が、提示する単価と比べる。 */
    list_unit_minor?: number | undefined
    unit_minor: number
    discount_minor: number
  }[]
  total_minor: number
  /** 値引きの理由。承認する人が読む。 */
  discount_reason?: string | undefined
  terms: string
  status: "draft" | "submitted" | "withdrawn"
  reason: string
  key: string
  today: string
  /** 取引先が利用中で、顧客の役割が今日有効か。取り下げでは、これより下の答えを使わない。 */
  isCustomerActive: boolean
  /** 取引先の名前と版が最新か。 */
  isCustomerCurrent: boolean
  /** 全ての明細の品名と版が最新で、今日提供しているか。 */
  areOfferingsCurrent: boolean
  /** 商談が取引先のもので、見積を出せる段階か。 */
  isOpportunityQualified: boolean
  /** 価格表を今も使っているか。価格表が無ければ使わない。 */
  isPriceListActive: boolean
  /** 各明細のプランが商品にあり、価格表の単価が今日の料金と同じか。 */
  areListPricesCorrect: boolean
  /** 宛先の人物が記録されているか。宛先が無ければ使わない。 */
  isRecipientKnown: boolean
}>

export class RecordQuotation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new QuotationChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      number: props.number,
      opportunity_id: props.opportunity_id,
      customer_id: props.customer_id,
      customer_revision: props.customer_revision,
      customer_name: props.customer_name,
      recipient_person_id: props.recipient_person_id,
      currency: props.currency,
      price_list_id: props.price_list_id,
      issued_on: props.issued_on,
      valid_through: props.valid_through,
      term_months: props.term_months,
      lines: props.lines,
      total_minor: props.total_minor,
      discount_reason: props.discount_reason,
      terms: props.terms,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.quotationRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("quotation_revision_conflict")
    }

    const quotation = loaded.latest ? loaded.latest.change(command) : QuotationEntity.open(command)

    if (quotation instanceof ApplicationError) {
      return quotation
    }

    if (props.status === "withdrawn") {
      return this.deps.quotationRepository.save(quotation, props.key)
    }

    if (props.valid_through < props.today) {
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

    if (props.price_list_id !== undefined && !props.isPriceListActive) {
      return new ConflictError("quotation_price_list_unavailable")
    }

    if (!props.areListPricesCorrect) {
      return new ConflictError("quotation_list_price_mismatch")
    }

    if (props.recipient_person_id !== undefined && !props.isRecipientKnown) {
      return new ConflictError("quotation_recipient_unavailable")
    }

    if (
      quotation.version.number !== undefined &&
      (await this.deps.quotationRepository.isNumberTaken(quotation.id, quotation.version.number))
    ) {
      return new ConflictError("quotation_number_taken")
    }

    return this.deps.quotationRepository.save(quotation, props.key)
  }
}

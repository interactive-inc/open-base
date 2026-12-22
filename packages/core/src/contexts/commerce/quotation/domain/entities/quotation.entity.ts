import { omitKeys } from "@open-base/core/lib/utils"
import {
  type QuotationCommand,
  QuotationChangeValue,
} from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"

function terms(quote: QuotationCommand) {
  const snapshot = omitKeys(quote, ["id", "expected_revision", "status", "reason"])
  return JSON.stringify(snapshot)
}

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  opportunityId: string
  customerId: string
  customerRevision: number
  customerName: string
  currency: string
  validThrough: string
  lines: {
    offering_id: string
    offering_revision: number
    offering_name: string
    quantity: number
    unit_minor: number
    discount_minor: number
  }[]
  totalMinor: number
  terms: string
  status: "draft" | "withdrawn" | "submitted"
  reason: string
}>

export class QuotationEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly opportunityId
  readonly customerId
  readonly customerRevision
  readonly customerName
  readonly currency
  readonly validThrough
  readonly lines
  readonly totalMinor
  readonly terms
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.opportunityId = props.opportunityId
    this.customerId = props.customerId
    this.customerRevision = props.customerRevision
    this.customerName = props.customerName
    this.currency = props.currency
    this.validThrough = props.validThrough
    this.lines = props.lines
    this.totalMinor = props.totalMinor
    this.terms = props.terms
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }
  static approvalPayload(quote: QuotationCommand) {
    if (quote.status !== "submitted") {
      return null
    }

    return {
      quotation_id: quote.id,
      quotation_revision: quote.expected_revision + 1,
      quotation_terms: terms(quote),
      currency: quote.currency,
      total_minor: quote.total_minor,
    }
  }
  /** 記録した版が、その依頼を記録したものか。同じ依頼の再送を見分ける。 */
  static isSame(recorded: QuotationCommand, change: QuotationCommand): boolean {
    return (
      JSON.stringify(new QuotationChangeValue(recorded)) ===
      JSON.stringify(new QuotationChangeValue(change))
    )
  }

  static change(previous: QuotationCommand | null, input: QuotationCommand) {
    const next = new QuotationChangeValue(input)

    if (!previous) {
      if (next.expected_revision !== 0 || next.status !== "draft") {
        return null
      }
    } else {
      if (
        previous.id !== next.id ||
        previous.expected_revision + 1 !== next.expected_revision ||
        previous.opportunity_id !== next.opportunity_id ||
        previous.customer_id !== next.customer_id ||
        previous.status === "withdrawn"
      ) {
        return null
      }

      if (next.status === "submitted" && previous.status !== "draft") {
        return null
      }

      if (next.status !== "draft" && terms(previous) !== terms(next)) {
        return null
      }
    }

    const payload = QuotationEntity.approvalPayload(next)

    if (payload && JSON.stringify(payload).length > 10000) {
      return null
    }

    return new QuotationEntity({
      id: next.id,
      expectedRevision: next.expected_revision,
      name: next.name,
      opportunityId: next.opportunity_id,
      customerId: next.customer_id,
      customerRevision: next.customer_revision,
      customerName: next.customer_name,
      currency: next.currency,
      validThrough: next.valid_through,
      lines: next.lines,
      totalMinor: next.total_minor,
      terms: next.terms,
      status: next.status,
      reason: next.reason,
    })
  }
}

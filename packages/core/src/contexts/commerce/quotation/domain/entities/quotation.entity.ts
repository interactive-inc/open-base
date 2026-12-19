import {
  quotationCommandSchema,
  type QuotationCommand,
} from "@open-base/core/commerce/quotation/domain/quotation-command"

function terms(quote: QuotationCommand) {
  const {
    id: _id,
    expected_revision: _revision,
    status: _status,
    reason: _reason,
    ...snapshot
  } = quote
  return JSON.stringify(snapshot)
}

export class QuotationEntity {
  private constructor(readonly command: QuotationCommand) {}
  static approvalPayload(quote: QuotationCommand) {
    if (quote.status !== "submitted") return null
    return {
      quotation_id: quote.id,
      quotation_revision: quote.expected_revision + 1,
      quotation_terms: terms(quote),
      currency: quote.currency,
      total_minor: quote.total_minor,
    }
  }
  static change(previous: QuotationCommand | null, input: QuotationCommand) {
    const next = quotationCommandSchema.parse(input)
    if (!previous) {
      if (next.expected_revision !== 0 || next.status !== "draft") return null
    } else {
      if (
        previous.id !== next.id ||
        previous.expected_revision + 1 !== next.expected_revision ||
        previous.opportunity_id !== next.opportunity_id ||
        previous.customer_id !== next.customer_id ||
        previous.status === "withdrawn"
      )
        return null
      if (next.status === "submitted" && previous.status !== "draft") return null
      if (next.status !== "draft" && terms(previous) !== terms(next)) return null
    }
    const payload = QuotationEntity.approvalPayload(next)
    if (payload && JSON.stringify(payload).length > 10000) return null
    return new QuotationEntity(next)
  }
}

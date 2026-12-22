import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { OrderReferences } from "@open-base/core/commerce/order/interface/ports/order-references"
import { ReadSubmittedQuotation } from "@open-base/core/commerce/quotation/interface/queries/read-submitted-quotation"
import type { QuotationCommand } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import { IsOrderAllocated } from "@open-base/core/work/project/interface/queries/is-order-allocated"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { CommerceQuotationReferences } from "@/api/http/commerce/quotation-references"

/** 受注が確かめる見積と案件を、それぞれの業務の公開操作で読む。 */
export class CommerceOrderReferences implements OrderReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    Object.freeze(this)
  }

  async readQuotation(id: string, revision: number) {
    const quotation = await new ReadSubmittedQuotation(this.c).execute({ id, revision })

    if (!quotation) {
      return null
    }

    return {
      payload: quotation.payload,
      submittedBy: quotation.submittedBy,
      submittedAt: quotation.submittedAt,
      isCurrent: quotation.isLatest && (await this.isQuotationCurrent(quotation.quote)),
    }
  }

  isAllocated(orderId: string) {
    return new IsOrderAllocated(this.c).execute({ id: orderId })
  }

  private async isQuotationCurrent(quote: QuotationCommand) {
    const references = new CommerceQuotationReferences(this.c, this.actor)

    return (
      quote.valid_through >= this.actor.now.toISOString().slice(0, 10) &&
      (await references.isCustomerCurrent({
        id: quote.customer_id,
        revision: quote.customer_revision,
        name: quote.customer_name,
      })) &&
      (await references.isOpportunityQualified(quote.opportunity_id, quote.customer_id)) &&
      (await references.areOfferingsCurrent(quote.lines))
    )
  }
}

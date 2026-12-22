import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { OrderReferences } from "@open-base/core/commerce/order/interface/ports/order-references"
import { ReadSubmittedQuotation } from "@open-base/core/commerce/quotation/interface/queries/read-submitted-quotation"
import { RequireUnallocatedOrder } from "@open-base/core/work/project/interface/queries/require-unallocated-order"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { CommerceReferences } from "@/api/http/commerce/commerce-references"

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
      guards: () => [
        quotation.guard,
        ...new CommerceReferences(this.c, this.actor).requireQuotation(quotation.quote),
      ],
    }
  }

  requireUnallocated(orderId: string) {
    return new RequireUnallocatedOrder(this.c).execute({ id: orderId })
  }
}

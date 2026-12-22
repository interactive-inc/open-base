import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import { AreOfferingsCurrent } from "@open-base/core/catalog/offering/interface/queries/are-offerings-current"
import { IsOpportunityQualified } from "@open-base/core/commerce/opportunity/interface/queries/is-opportunity-qualified"
import type { QuotationReferences } from "@open-base/core/commerce/quotation/interface/ports/quotation-references"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

type Customer = Parameters<QuotationReferences["isCustomerCurrent"]>[0]
type Offerings = Parameters<QuotationReferences["areOfferingsCurrent"]>[0]

/** 見積が確かめる取引先、商談、商品を、それぞれの業務の公開操作で読む。 */
export class CommerceQuotationReferences implements QuotationReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    Object.freeze(this)
  }

  async isCustomerCurrent(customer: Customer) {
    this.requireReadable("counterparty", "customer_reference_forbidden")

    const isActive = await new IsPartyActive(this.c).execute({
      id: customer.id,
      role: "customer",
      date: this.today,
    })

    return isActive && new IsCustomerVersionCurrent(this.c).execute(customer)
  }

  isOpportunityQualified(opportunityId: string, customerId: string) {
    return new IsOpportunityQualified(this.c).execute({ id: opportunityId, customer: customerId })
  }

  async areOfferingsCurrent(offerings: Offerings) {
    this.requireReadable("offering", "offering_reference_forbidden")

    return new AreOfferingsCurrent(this.c).execute({ items: offerings, date: this.today })
  }

  private get today() {
    return this.actor.now.toISOString().slice(0, 10)
  }

  /** 参照先の業務が無効か、読む権限が無ければ、有無を答えずに断る。 */
  private requireReadable(feature: "counterparty" | "offering", message: string) {
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: this.c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: this.c.env.DISABLED_DEFAULT_APPS,
    })

    if (disabled.includes(feature) || !this.actor.permissionKeys.has(`${feature}:read`)) {
      throw new HTTPException(403, { message })
    }
  }
}

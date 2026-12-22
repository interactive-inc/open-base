import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { RequireQualifiedOpportunity } from "@open-base/core/commerce/opportunity/interface/queries/require-qualified-opportunity"
import { RequireCurrentOfferings } from "@open-base/core/catalog/offering/interface/queries/require-current-offerings"
import { RequireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"
import type { QuotationCommand } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { RequireOpenOpportunity } from "@open-base/core/commerce/opportunity/interface/queries/require-open-opportunity"
import { RequireActiveCustomer } from "@open-base/core/external/counterparty/interface/queries/require-active-customer"
import type { OpportunityDeletionReferences } from "@open-base/core/commerce/opportunity/application/delete-opportunity"
import { RequireOpportunityUnreferencedByActivities } from "@open-base/core/commerce/activity/interface/queries/require-opportunity-unreferenced-by-activities"
import { RequireOpportunityUnreferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/require-opportunity-unreferenced-by-quotations"
import { RequireOpportunityUnreferencedByOrders } from "@open-base/core/commerce/order/interface/queries/require-opportunity-unreferenced-by-orders"
import { RequireOpportunityUnreferencedByTargetSnapshots } from "@open-base/core/commerce/target/interface/queries/require-opportunity-unreferenced-by-target-snapshots"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

/**
 * 商談、営業活動、見積、受注の主体。商談を消すときは、営業活動、見積、受注、営業目標の見込みの写しの公開の文で、どれも
 * その商談を指していないことを削除と同じバッチで確かめる。
 */
export class CommerceReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {}
  get disabled() {
    return resolveDisabledFeatureKeys({
      enabledOptInApps: this.c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: this.c.env.DISABLED_DEFAULT_APPS,
    })
  }
  get date() {
    return this.actor.now.toISOString().slice(0, 10)
  }
  readonly requireCustomer = (id: string) => {
    if (
      this.disabled.includes("counterparty") ||
      !this.actor.permissionKeys.has("counterparty:read")
    ) {
      throw new HTTPException(403, { message: "customer_reference_forbidden" })
    }
    return new RequireActiveCustomer(this.c).execute({ id, date: this.date })
  }
  readonly requireQuotation = (quote: QuotationCommand) => {
    if (this.disabled.includes("offering") || !this.actor.permissionKeys.has("offering:read")) {
      throw new HTTPException(403, { message: "offering_reference_forbidden" })
    }
    return [
      batchGuard(this.actor.db, sql`${quote.valid_through} >= ${this.date}`),
      this.requireCustomer(quote.customer_id),
      new RequireCustomerVersion(this.c).execute({
        id: quote.customer_id,
        revision: quote.customer_revision,
        name: quote.customer_name,
      }),
      new RequireQualifiedOpportunity(this.c).execute({
        id: quote.opportunity_id,
        customer: quote.customer_id,
      }),
      new RequireCurrentOfferings(this.c).execute({ items: quote.lines, date: this.date }),
    ]
  }
  readonly requireOpportunity = (id: string) => new RequireOpenOpportunity(this.c).execute({ id })
  get opportunityDeletion() {
    return {
      unreferenced: (id) => [
        new RequireOpportunityUnreferencedByActivities(this.c).execute({ opportunityId: id }),
        new RequireOpportunityUnreferencedByQuotations(this.c).execute({ opportunityId: id }),
        new RequireOpportunityUnreferencedByOrders(this.c).execute({ opportunityId: id }),
        new RequireOpportunityUnreferencedByTargetSnapshots(this.c).execute({ opportunityId: id }),
      ],
    } satisfies OpportunityDeletionReferences<D1PreparedStatement>
  }
}

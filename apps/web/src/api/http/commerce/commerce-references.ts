import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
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
 * 商談と営業活動の主体。商談を消すときは、営業活動、見積、受注、営業目標の見込みの写しの公開の文で、どれも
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

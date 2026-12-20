import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { prepareOrderApproval } from "@/api/http/prepare-order-approval"
import type { OrderCommand } from "@open-base/core/commerce/order/domain/order-command"
import { requireQualifiedOpportunity } from "@open-base/core/commerce/opportunity/interface/queries/require-qualified-opportunity"
import { requireCurrentOfferings } from "@open-base/core/catalog/offering/interface/queries/require-current-offerings"
import { requireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"
import type { QuotationCommand } from "@open-base/core/commerce/quotation/domain/quotation-command"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { requireOpenOpportunity } from "@open-base/core/commerce/opportunity/interface/queries/require-open-opportunity"
import { requireActiveCustomer } from "@open-base/core/external/counterparty/interface/queries/require-active-customer"
import type { OpportunityDeletionPreparation } from "@open-base/core/commerce/opportunity/application/delete-opportunity"
import { requireOpportunityUnreferenced as requireUnreferencedByActivities } from "@open-base/core/commerce/activity/interface/queries/require-opportunity-unreferenced"
import { requireOpportunityUnreferenced as requireUnreferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/require-opportunity-unreferenced"
import { requireOpportunityUnreferenced as requireUnreferencedByOrders } from "@open-base/core/commerce/order/interface/queries/require-opportunity-unreferenced"
import { requireOpportunityUnreferenced as requireUnreferencedBySnapshots } from "@open-base/core/commerce/target/interface/queries/require-opportunity-unreferenced"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"

/**
 * 商談、営業活動、見積、受注の主体。商談を消すときは、営業活動、見積、受注、営業目標の見込みの写しの公開の文で、どれも
 * その商談を指していないことを削除と同じバッチで確かめる。
 */
export async function prepareCommerceActor(
  c: Context<HonoEnv>,
  permission: `${"opportunity" | "activity" | "quotation" | "order"}:${"read" | "write"}`,
) {
  const actor = await prepareEmployedActor(c, permission)
  if (
    (permission.startsWith("order:") && !actor.permissionKeys.has("quotation:read")) ||
    !actor.permissionKeys.has("opportunity:read") ||
    !actor.permissionKeys.has(permission.replace(/:write$/, ":read"))
  )
    throw new HTTPException(403, { message: "permission_required" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const date = actor.now.toISOString().slice(0, 10)
  const requireCustomer = (id: string) => {
    if (disabled.includes("counterparty") || !actor.permissionKeys.has("counterparty:read"))
      throw new HTTPException(403, { message: "customer_reference_forbidden" })
    return requireActiveCustomer(actor.db, id, date)
  }
  const requireQuotation = (quote: QuotationCommand) => {
    if (disabled.includes("offering") || !actor.permissionKeys.has("offering:read"))
      throw new HTTPException(403, { message: "offering_reference_forbidden" })
    return [
      batchGuard(actor.db, sql`${quote.valid_through} >= ${date}`),
      requireCustomer(quote.customer_id),
      requireCustomerVersion(
        actor.db,
        quote.customer_id,
        quote.customer_revision,
        quote.customer_name,
      ),
      requireQualifiedOpportunity(actor.db, quote.opportunity_id, quote.customer_id),
      requireCurrentOfferings(actor.db, quote.lines, date),
    ]
  }
  return {
    ...actor,
    requireCustomer,
    requireQuotation,
    requireApproval: (order: OrderCommand) =>
      prepareOrderApproval(actor, c.env.SALES_QUOTATION_PROCEDURE, order, requireQuotation),
    requireOpportunity: (id: string) => requireOpenOpportunity(actor.db, id),
    opportunityDeletion: {
      unreferenced: (id) => [
        requireUnreferencedByActivities(actor.db, id),
        requireUnreferencedByQuotations(actor.db, id),
        requireUnreferencedByOrders(actor.db, id),
        requireUnreferencedBySnapshots(actor.db, id),
      ],
    } satisfies OpportunityDeletionPreparation,
  }
}

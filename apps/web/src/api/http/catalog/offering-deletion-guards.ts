import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireOfferingUnreferencedByInventory } from "@open-base/core/commerce/inventory/interface/queries/require-offering-unreferenced-by-inventory"
import { RequireOfferingUnreferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/require-offering-unreferenced-by-quotations"
import { RequireOfferingUnreferencedByOrders } from "@open-base/core/commerce/order/interface/queries/require-offering-unreferenced-by-orders"
import { RequireOfferingUnreferencedByProjects } from "@open-base/core/work/project/interface/queries/require-offering-unreferenced-by-projects"

/**
 * 商品・サービスを消すときに、在庫の品目、見積、受注、案件の公開の文で、どの版もその商品を指していないことを削除と
 * 同じバッチで確かめる文を組み立てる。業務context同士は直接依存しないので、合成側が並べる。
 */
export function offeringDeletionGuards(c: Context) {
  return (offeringId: string) => [
    new RequireOfferingUnreferencedByInventory(c).execute({ offeringId }),
    new RequireOfferingUnreferencedByQuotations(c).execute({ offeringId }),
    new RequireOfferingUnreferencedByOrders(c).execute({ offeringId }),
    new RequireOfferingUnreferencedByProjects(c).execute({ offeringId }),
  ]
}

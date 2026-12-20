import { requireOfferingUnreferenced as requireUnreferencedByInventory } from "@open-base/core/commerce/inventory/interface/queries/require-offering-unreferenced"
import { requireOfferingUnreferenced as requireUnreferencedByQuotations } from "@open-base/core/commerce/quotation/interface/queries/require-offering-unreferenced"
import { requireOfferingUnreferenced as requireUnreferencedByOrders } from "@open-base/core/commerce/order/interface/queries/require-offering-unreferenced"
import { requireOfferingUnreferenced as requireUnreferencedByProjects } from "@open-base/core/work/project/interface/queries/require-offering-unreferenced"

/**
 * 商品・サービスを消すときに、在庫の品目、見積、受注、案件の公開の文で、どの版もその商品を指していないことを削除と
 * 同じバッチで確かめる文を組み立てる。業務context同士は直接依存しないので、合成側が並べる。
 */
export function prepareOfferingUnreferenced(db: D1Database) {
  return (offeringId: string) => [
    requireUnreferencedByInventory(db, offeringId),
    requireUnreferencedByQuotations(db, offeringId),
    requireUnreferencedByOrders(db, offeringId),
    requireUnreferencedByProjects(db, offeringId),
  ]
}

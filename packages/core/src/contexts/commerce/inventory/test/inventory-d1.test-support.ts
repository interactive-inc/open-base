import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import { repositoryFake } from "@open-base/core/lib/database/context.test-support"
import { IsProductRevisionRegistered } from "@open-base/core/catalog/offering/interface/queries/is-product-revision-registered"
import { IsOrderConfirmed } from "@open-base/core/commerce/order/interface/queries/is-order-confirmed"
import { IsPurchaseReceived } from "@open-base/core/commerce/purchase/interface/queries/is-purchase-received"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"

/**
 * 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置き、在庫のRepositoryとAdapterを組み立てる。
 * 商品、購買、受注は使えるものとし、その照会は経路の試験で確かめる。監査の文は並べず、読んだ記録は `disclosed` に残す。`at` で記録の時刻を変えた組み立てを返す。
 */
export async function setupInventory() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const disclosed: Array<{
    target: string
    records: ReadonlyArray<{ id: string; revision: number }>
  }> = []
  const at = (now: Date) => {
    const c: RevisionAccess = {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now,
      disclose: async (target, records) => {
        disclosed.push({ target, records })
      },
      audit: () => [],
    }
    const context = withRevisionAccess(createContext(db), c)
    return {
      context,
      inventoryItemRepository: new InventoryItemRepository(context),
      inventoryLocationRepository: new InventoryLocationRepository(context),
      inventoryMovementRepository: new InventoryMovementRepository(context),
      inventoryStocktakeRepository: new InventoryStocktakeRepository(context),
      inventoryEntryAdapter: new InventoryEntryAdapter(context),
      isProductRevisionRegistered: repositoryFake(IsProductRevisionRegistered, {
        execute: async () => true,
      }),
      isPurchaseReceived: repositoryFake(IsPurchaseReceived, { execute: async () => true }),
      isOrderConfirmed: repositoryFake(IsOrderConfirmed, { execute: async () => true }),
    }
  }
  return { db, accountId, disclosed, at, ...at(new Date("2027-04-10T00:00:00.000Z")) }
}

import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { InventoryEntryAdapter } from "@open-base/core/commerce/inventory/infrastructure/adapters/inventory-entry.adapter"
import { InventoryItemRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-item.repository"
import { InventoryLocationRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-location.repository"
import { InventoryMovementRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-movement.repository"
import { InventoryStocktakeRepository } from "@open-base/core/commerce/inventory/infrastructure/repositories/inventory-stocktake.repository"

/**
 * 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置き、在庫のRepositoryとAdapterを組み立てる。
 * 監査の文は並べず、読んだ記録は `disclosed` に残す。`at` で記録の時刻を変えた組み立てを返す。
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
    const c: CatalogStorageContext = {
      db,
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now,
      disclose: async (target, records) => {
        disclosed.push({ target, records })
      },
      audit: () => [],
    }
    return {
      items: new InventoryItemRepository(c),
      locations: new InventoryLocationRepository(c),
      movements: new InventoryMovementRepository(c),
      stocktakes: new InventoryStocktakeRepository(c),
      entries: new InventoryEntryAdapter(c),
    }
  }
  return { db, accountId, disclosed, at, ...at(new Date("2027-04-10T00:00:00.000Z")) }
}

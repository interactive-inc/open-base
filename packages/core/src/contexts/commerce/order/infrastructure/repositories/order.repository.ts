import { loadCatalogRevision } from "@/lib/d1/load-catalog-revision"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions } from "@/database/schema/commerce/order/orders"
import { type OrderCommand } from "@/contexts/commerce/order/domain/order-command"
import {
  orderSnapshotSchema,
  type OrderSnapshot,
  type OrderEntity,
} from "@/contexts/commerce/order/domain/entities/order.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: orderCatalogRevisions, target: "order" }
export class OrderRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<OrderSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.quotation_id')=${search} OR instr(lower(json_extract(snapshot_json,'$.confirmation_reference')),lower(${search}))>0`,
      },
      query,
    )
  }
  async load(command: OrderCommand, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, orderCatalogRevisions, {
      id: command.id,
      key,
      compare: "first",
    })
    const parse = (row: { snapshot_json: string }) =>
      orderSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(order: OrderEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (!references.length) throw new Error("missing_order_guards")
    return saveCatalogRevision(this.c, storage, { command: order.snapshot, key, references })
  }
}

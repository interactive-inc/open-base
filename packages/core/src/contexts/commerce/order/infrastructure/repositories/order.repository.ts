import { type OrderCommand } from "@/contexts/commerce/order/domain/order-command"
import {
  orderSnapshotSchema,
  type OrderSnapshot,
  type OrderEntity,
} from "@/contexts/commerce/order/domain/entities/order.entity"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "order_catalog_revisions", target: "order" }
export class OrderRepository {
  constructor(private readonly c: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<OrderSnapshot>(
      this.c,
      {
        ...storage,
        predicate:
          "json_extract(snapshot_json,'$.quotation_id')=?2 OR instr(lower(json_extract(snapshot_json,'$.confirmation_reference')),lower(?2))>0",
      },
      query,
    )
  }
  async load(command: OrderCommand, key: string) {
    const { db, guards, accountId } = this.c
    const [replay, first] = await db.batch<{
      record_id: string
      revision: number
      snapshot_json: string
    }>([
      db
        .prepare(
          "SELECT record_id,revision,snapshot_json FROM order_catalog_revisions WHERE actor_account_id=? AND idempotency_key=?",
        )
        .bind(accountId, key),
      db
        .prepare(
          "SELECT snapshot_json FROM order_catalog_revisions WHERE record_id=? AND revision=1",
        )
        .bind(command.id),
      ...guards,
    ])
    const saved = replay?.results[0]
    const original = first?.results[0]
    const parse = (row: { snapshot_json: string }) =>
      orderSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: saved ? { snapshot: parse(saved), revision: saved.revision } : null,
      original: original ? parse(original) : null,
    }
  }
  save(order: OrderEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (!references.length) throw new Error("missing_order_guards")
    return saveCatalogRevision(this.c, storage, { command: order.snapshot, key, references })
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions } from "@open-base/core/database/schema/commerce/order/orders"
import { type OrderCommand } from "@open-base/core/commerce/order/domain/values/order-change.value"
import {
  type OrderSnapshot,
  orderSnapshotSchema,
  type OrderEntity,
} from "@open-base/core/commerce/order/domain/entities/order.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: orderCatalogRevisions, target: "order" }
export class OrderRepository {
  static revisionOf(entity: OrderEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      quotation_id: entity.quotationId,
      quotation_revision: entity.quotationRevision,
      application_number: entity.applicationNumber,
      confirmation_reference: entity.confirmationReference,
      status: entity.status,
      reason: entity.reason,
      agreement: entity.agreement,
    }
  }

  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<OrderSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.quotation_id')=${search} OR instr(lower(json_extract(snapshot_json,'$.confirmation_reference')),lower(${search}))>0`,
      },
      query,
    )
  }
  async load(command: OrderCommand, key: string) {
    const loaded = await this.c.var.revisions.load(orderCatalogRevisions, {
      id: command.id,
      key,
      compare: "first",
    })
    const replay = loaded.replay
    const current = loaded.current
    const parse = (row: { snapshot_json: string }) =>
      orderSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(order: OrderEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (!references.length) throw new Error("missing_order_guards")
    return this.c.var.revisions.save(storage, {
      command: OrderRepository.revisionOf(order),
      key,
      references,
    })
  }
}

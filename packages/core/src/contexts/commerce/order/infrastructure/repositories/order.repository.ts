import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { orderCatalogRevisions } from "@open-base/core/database/schema/commerce/order/orders"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import {
  type OrderRecord,
  orderRecordSchema,
} from "@open-base/core/commerce/order/lib/order-record"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: orderCatalogRevisions, target: "order" }

export class OrderRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<OrderRecord>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.quotation_id')=${search} OR instr(lower(json_extract(snapshot_json,'$.confirmation_reference')),lower(${search}))>0`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、確定した版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(orderCatalogRevisions, {
      id,
      key,
      compare: "first",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      confirmed: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  save(order: OrderEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (!references.length) {
      throw new Error("missing_order_guards")
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRecord(order),
      key,
      references,
    })
  }

  private restore(json: string): OrderEntity {
    const record = orderRecordSchema.parse(JSON.parse(json))

    return new OrderEntity({
      id: record.id,
      revision: record.expected_revision === 0 ? 1 : 2,
      quotationId: record.quotation_id,
      quotationRevision: record.quotation_revision,
      applicationNumber: record.application_number,
      confirmationReference: record.confirmation_reference,
      status: record.status,
      reason: record.reason,
      agreement: record.agreement,
    })
  }

  private toRecord(order: OrderEntity): OrderRecord {
    return {
      id: order.id,
      expected_revision: order.revision === 1 ? 0 : 1,
      quotation_id: order.quotationId,
      quotation_revision: order.quotationRevision,
      application_number: order.applicationNumber,
      confirmation_reference: order.confirmationReference,
      status: order.status,
      reason: order.reason,
      agreement: order.agreement,
    }
  }
}

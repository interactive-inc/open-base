import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { orderCatalogRevisions } from "@open-base/core/database/schema/commerce/order"
import { OrderEntity } from "@open-base/core/commerce/order/domain/entities/order.entity"
import { OrderAgreementValue } from "@open-base/core/commerce/order/domain/values/order-agreement.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  quotation_id: z.uuid(),
  quotation_revision: z.number().int().min(2).max(2147483647),
  application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
  /** 申請番号の無い受注だけが持つ、承認を省いた理由。 */
  approval_waiver: z.literal("list_price").optional(),
  confirmation_reference: z.string().trim().min(1).max(300),
  status: z.enum(["confirmed", "cancelled"]),
  reason: z.string().trim().min(1).max(1000),
  agreement: z.strictObject({
    name: z.string(),
    number: z.string().optional(),
    opportunity_id: z.string(),
    customer_id: z.string(),
    customer_revision: z.number(),
    customer_name: z.string(),
    recipient_person_id: z.string().optional(),
    currency: z.string(),
    price_list_id: z.string().optional(),
    valid_through: z.string(),
    lines: z.array(
      z.strictObject({
        offering_id: z.string(),
        offering_revision: z.number(),
        offering_name: z.string(),
        plan_id: z.string().optional(),
        quantity: z.number(),
        list_unit_minor: z.number().optional(),
        unit_minor: z.number(),
        discount_minor: z.number(),
      }),
    ),
    total_minor: z.number(),
    discount_reason: z.string().optional(),
    terms: z.string(),
  }),
})

const storage = { table: orderCatalogRevisions, target: "order" }

export class OrderRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<Readonly<z.infer<typeof rowSchema>>>(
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

  save(order: OrderEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(order),
      key,
    })
  }

  private restore(json: string): OrderEntity {
    const row = rowSchema.parse(JSON.parse(json))

    const order = new OrderEntity({
      id: row.id,
      revision: row.expected_revision === 0 ? 1 : 2,
      quotationId: row.quotation_id,
      quotationRevision: row.quotation_revision,
      applicationNumber: row.application_number,
      confirmationReference: row.confirmation_reference,
      status: row.status,
      reason: row.reason,
      agreement: new OrderAgreementValue(row.agreement),
    })

    // 承認を省いた理由は申請番号の有無から導けるので、保存した値と違えば壊れた記録として扱う。
    if (order.approvalWaiver !== row.approval_waiver) {
      throw new Error("inconsistent order")
    }

    return order
  }

  private toRow(order: OrderEntity): z.infer<typeof rowSchema> {
    return {
      id: order.id,
      expected_revision: order.revision === 1 ? 0 : 1,
      quotation_id: order.quotationId,
      quotation_revision: order.quotationRevision,
      application_number: order.applicationNumber,
      approval_waiver: order.approvalWaiver,
      confirmation_reference: order.confirmationReference,
      status: order.status,
      reason: order.reason,
      agreement: order.agreement,
    }
  }
}

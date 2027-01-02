import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError } from "@open-base/core/lib/errors"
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
  contract: z
    .strictObject({
      id: z.uuid().lowercase(),
      revision: z.number().int().positive().max(2147483647),
    })
    .nullable()
    .optional(),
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
    issued_on: z.string().optional(),
    valid_through: z.string(),
    term_months: z.number().optional(),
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

/** 同じ受注条件に対して契約側が確かめた版を、受注と同時に検査する。 */
type OrderContractProof = Readonly<{
  id: string
  revision: number
  customerId: string
  currency: string
  guard: D1PreparedStatement
}>

const storage = { table: orderCatalogRevisions, target: "order" }

export class OrderRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery & { contract_id?: string }) {
    return this.c.var.revisions.read<Readonly<z.infer<typeof rowSchema>>>(
      {
        ...storage,
        scope: query.contract_id
          ? sql`json_extract(current.snapshot_json,'$.contract.id')=${query.contract_id}`
          : undefined,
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

  async save(order: OrderEntity, key: string, proof?: OrderContractProof) {
    const saved = await this.c.var.revisions.save(storage, {
      command: this.toRow(order),
      references: proof ? [proof.guard] : [],
      key,
    })

    if (
      saved instanceof ConflictError &&
      saved.code === "catalog_write_conflict" &&
      saved.cause instanceof Error &&
      saved.cause.message.includes("catalog_revision_conflict:order_allocated")
    ) {
      return new ConflictError("order_allocated", undefined, { cause: saved })
    }

    if (
      saved instanceof ConflictError &&
      saved.cause instanceof Error &&
      saved.cause.message.includes("catalog_revision_conflict:order_contract_limit")
    ) {
      return new ConflictError("order_contract_limit", undefined, { cause: saved })
    }

    return saved
  }

  private restore(json: string): OrderEntity {
    const row = rowSchema.parse(JSON.parse(json))

    return new OrderEntity({
      id: row.id,
      revision: row.expected_revision === 0 ? 1 : 2,
      quotationId: row.quotation_id,
      quotationRevision: row.quotation_revision,
      applicationNumber: row.application_number,
      contract: row.contract ?? null,
      confirmationReference: row.confirmation_reference,
      status: row.status,
      reason: row.reason,
      agreement: new OrderAgreementValue(row.agreement),
    })
  }

  private toRow(order: OrderEntity): z.infer<typeof rowSchema> {
    return {
      id: order.id,
      expected_revision: order.revision === 1 ? 0 : 1,
      quotation_id: order.quotationId,
      quotation_revision: order.quotationRevision,
      application_number: order.applicationNumber,
      ...(order.contract ? { contract: order.contract } : {}),
      confirmation_reference: order.confirmationReference,
      status: order.status,
      reason: order.reason,
      agreement: order.agreement,
    }
  }
}

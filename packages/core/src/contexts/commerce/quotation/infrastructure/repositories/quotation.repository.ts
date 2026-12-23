import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { z } from "zod"

const text = z.string().trim().min(1).max(200)

const revision = z.number().int().min(1).max(2147483647)

const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

const line = z
  .strictObject({
    offering_id: z.uuid(),
    offering_revision: revision,
    offering_name: text,
    quantity: z.number().int().positive().max(1000000),
    unit_minor: money,
    discount_minor: money,
  })
  .refine(
    (item) =>
      Number.isSafeInteger(item.quantity * item.unit_minor) &&
      item.quantity * item.unit_minor >= item.discount_minor,
    "invalid line amount",
  )

/** 保存した見積の版。 */
const snapshotSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    opportunity_id: z.uuid(),
    customer_id: z.uuid(),
    customer_revision: revision,
    customer_name: text,
    currency: z.string().regex(/^[A-Z]{3}$/),
    valid_through: z.iso.date(),
    lines: z.array(line).min(1).max(50),
    total_minor: money,
    terms: z.string().trim().min(1).max(2000),
    status: z.enum(["draft", "submitted", "withdrawn"]),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(
    (quote) =>
      quote.lines.reduce(
        (sum, item) => sum + (item.quantity * item.unit_minor - item.discount_minor),
        0,
      ) === quote.total_minor,
    "quotation total mismatch",
  )

type QuotationSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: quotationCatalogRevisions, target: "quotation" }
export class QuotationRepository {
  static revisionOf(entity: QuotationEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      opportunity_id: entity.opportunityId,
      customer_id: entity.customerId,
      customer_revision: entity.customerRevision,
      customer_name: entity.customerName,
      currency: entity.currency,
      valid_through: entity.validThrough,
      lines: entity.lines,
      total_minor: entity.totalMinor,
      terms: entity.terms,
      status: entity.status,
      reason: entity.reason,
    }
  }

  constructor(private readonly c: Context) {}
  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<QuotationSnapshot>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.opportunity_id')=${search}`,
      },
      query,
    )

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const command = snapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })

      return { ...row, approval_payload: QuotationEntity.approvalPayload(command) }
    })
  }
  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(quotationCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  save(quotation: QuotationEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: QuotationRepository.revisionOf(quotation),
      key,
    })
  }

  private restore(json: string): QuotationSnapshot {
    return snapshotSchema.parse(JSON.parse(json))
  }
}

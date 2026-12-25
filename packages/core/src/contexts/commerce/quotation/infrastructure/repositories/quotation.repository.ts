import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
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
  status: z.enum(["draft", "submitted", "withdrawn"]),
  reason: z.string(),
})

const storage = { table: quotationCatalogRevisions, target: "quotation" }

export class QuotationRepository {
  constructor(private readonly c: Context) {}

  /** 見積の版を、承認に回す本文を付けて返す。`opportunity_id` と `number` は、その商談か番号の見積だけに絞る。 */
  async list(query: CatalogQuery & { opportunity_id?: string; number?: string }) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.opportunity_id')=${search}`,
        scope: and(
          query.opportunity_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.opportunity_id') = ${query.opportunity_id}`,
          query.number === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.number') = ${query.number}`,
        ),
      },
      query,
    )

    return rows.map((row) => {
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const quotation = this.restore({ ...snapshot, expected_revision: row.revision - 1 })

      return { ...row, approval_payload: quotation.approvalPayload }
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
      replay: loaded.replay ? this.restore(JSON.parse(loaded.replay.snapshot_json)) : null,
      latest: loaded.current ? this.restore(JSON.parse(loaded.current.snapshot_json)) : null,
    }
  }

  /** 別の見積が同じ番号を持つか。番号は付けた後の版で変えないので、どの版でも照合できる。 */
  async isNumberTaken(id: string, number: string) {
    const result = (
      await this.c.env.DB.batch<{ taken: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT EXISTS (SELECT 1 FROM ${quotationCatalogRevisions} WHERE record_id != ${id} AND json_extract(snapshot_json, '$.number') = ${number}) AS taken`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.taken === 1
  }

  save(quotation: QuotationEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(quotation),
      key,
    })
  }

  private toRow(quotation: QuotationEntity): z.infer<typeof rowSchema> {
    return {
      id: quotation.id,
      expected_revision: quotation.version.expected_revision,
      name: quotation.version.name,
      number: quotation.version.number,
      opportunity_id: quotation.version.opportunity_id,
      customer_id: quotation.version.customer_id,
      customer_revision: quotation.version.customer_revision,
      customer_name: quotation.version.customer_name,
      recipient_person_id: quotation.version.recipient_person_id,
      currency: quotation.version.currency,
      price_list_id: quotation.version.price_list_id,
      valid_through: quotation.version.valid_through,
      lines: quotation.version.lines,
      total_minor: quotation.version.total_minor,
      discount_reason: quotation.version.discount_reason,
      terms: quotation.version.terms,
      status: quotation.version.status,
      reason: quotation.version.reason,
    }
  }

  private restore(stored: unknown) {
    return new QuotationEntity({ version: new QuotationChangeValue(rowSchema.parse(stored)) })
  }
}

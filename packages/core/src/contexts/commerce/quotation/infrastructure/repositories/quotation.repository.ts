import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql } from "drizzle-orm"
import { quotationCatalogRevisions } from "@open-base/core/database/schema/commerce/quotation"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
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
  status: z.enum(["draft", "submitted", "withdrawn"]),
  reason: z.string(),
})

const storage = { table: quotationCatalogRevisions, target: "quotation" }

export class QuotationRepository {
  constructor(private readonly c: Context) {}

  /** 見積の版を、承認に回す本文を付けて返す。`opportunity_id` と `number` は、その商談か番号の見積だけに絞る。 */
  async list(
    query: CatalogQuery & {
      opportunity_id?: string
      number?: string
      customer_id?: string
      customer_name?: string
      issued_from?: string
      issued_to?: string
      currency?: string
      min_amount_minor?: number
      max_amount_minor?: number
      status?: string
    },
  ) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.opportunity_id')=${search}`,
        scope: and(
          query.customer_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.customer_id')=${query.customer_id}`,
          query.status === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.status')=${query.status}`,
          query.issued_from === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.issued_on')>=${query.issued_from}`,
          query.issued_to === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.issued_on')<=${query.issued_to}`,
          query.currency === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.currency')=${query.currency}`,
          query.min_amount_minor === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.total_minor')>=${query.min_amount_minor}`,
          query.max_amount_minor === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.total_minor')<=${query.max_amount_minor}`,
          query.customer_name === undefined
            ? undefined
            : sql`instr(lower(json_extract(current.snapshot_json,'$.customer_name')),lower(${query.customer_name}))>0`,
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
  isNumberTaken(id: string, number: string): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${quotationCatalogRevisions} WHERE record_id != ${id} AND json_extract(snapshot_json, '$.number') = ${number})`,
    )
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
      issued_on: quotation.version.issued_on,
      valid_through: quotation.version.valid_through,
      term_months: quotation.version.term_months,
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

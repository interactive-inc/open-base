import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { quotationCatalogRevisions as quotations } from "@open-base/core/database/schema/commerce/quotation/quotations"
import { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
  revision: number
}>

export class ReadSubmittedQuotation {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const row = await toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({
          snapshot_json: quotations.snapshotJson,
          recorded_at: quotations.recordedAt,
          actor_account_id: quotations.actorAccountId,
          is_latest:
            sql<number>`${quotations.revision} = (SELECT max(revision) FROM ${quotations} WHERE ${quotations.recordId} = ${props.id})`.as(
              "is_latest",
            ),
        })
        .from(quotations)
        .where(and(eq(quotations.recordId, props.id), eq(quotations.revision, props.revision))),
    ).first<{
      snapshot_json: string
      recorded_at: string
      actor_account_id: string
      is_latest: number
    }>()

    if (!row) {
      return null
    }

    const quote = QuotationChangeValue.schema.parse(JSON.parse(row.snapshot_json))
    const payload = QuotationEntity.approvalPayload(quote)

    if (!payload) {
      return null
    }

    return {
      quote,
      payload,
      isLatest: row.is_latest === 1,
      submittedBy: row.actor_account_id,
      submittedAt: row.recorded_at,
    }
  }
}

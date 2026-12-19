import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { quotationCatalogRevisions as quotations } from "@open-base/core/database/schema/commerce/quotation/quotations"
import { quotationCommandSchema } from "@open-base/core/commerce/quotation/domain/quotation-command"
import { QuotationEntity } from "@open-base/core/commerce/quotation/domain/entities/quotation.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export async function readSubmittedQuotation(db: D1Database, id: string, revision: number) {
  const row = await toD1Statement(
    db,
    new QueryBuilder()
      .select({
        snapshot_json: quotations.snapshotJson,
        recorded_at: quotations.recordedAt,
        actor_account_id: quotations.actorAccountId,
      })
      .from(quotations)
      .where(and(eq(quotations.recordId, id), eq(quotations.revision, revision))),
  ).first<{ snapshot_json: string; recorded_at: string; actor_account_id: string }>()
  if (!row) return null
  const quote = quotationCommandSchema.parse(JSON.parse(row.snapshot_json))
  const payload = QuotationEntity.approvalPayload(quote)
  if (!payload) return null
  const guard = batchGuard(
    db,
    sql`(SELECT max(${quotations.revision}) FROM ${quotations} WHERE ${quotations.recordId}=${id})=${revision}`,
  )
  return {
    quote,
    payload,
    guard,
    submittedBy: row.actor_account_id,
    submittedAt: new Date(row.recorded_at),
  }
}

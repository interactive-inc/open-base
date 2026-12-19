import { quotationCommandSchema } from "@/contexts/commerce/quotation/domain/quotation-command"
import { QuotationEntity } from "@/contexts/commerce/quotation/domain/entities/quotation.entity"

export async function readSubmittedQuotation(db: D1Database, id: string, revision: number) {
  const row = await db
    .prepare(
      "SELECT snapshot_json,recorded_at,actor_account_id FROM quotation_catalog_revisions WHERE record_id=? AND revision=?",
    )
    .bind(id, revision)
    .first<{ snapshot_json: string; recorded_at: string; actor_account_id: string }>()
  if (!row) return null
  const quote = quotationCommandSchema.parse(JSON.parse(row.snapshot_json))
  const payload = QuotationEntity.approvalPayload(quote)
  if (!payload) return null
  const guard = db
    .prepare(`
 SELECT CASE WHEN (SELECT max(revision) FROM quotation_catalog_revisions WHERE record_id=?)=?
 THEN 1 ELSE json_extract('', '$') END AS ok
 `)
    .bind(id, revision)
  return {
    quote,
    payload,
    guard,
    submittedBy: row.actor_account_id,
    submittedAt: new Date(row.recorded_at),
  }
}

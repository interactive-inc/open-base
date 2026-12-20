import { sql } from "drizzle-orm"
import { invoiceRevisions as invoices } from "@open-base/core/database/schema/accounting/invoice/invoices"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 連絡先を消すときに、削除と同じバッチで請求書の宛先の参照を検査する。請求書のどの版も連絡先を指していなければ通し、
 * 一つでも指していれば全体を取り消す。交付した請求書の宛先は変えないので、その連絡先は消せない。
 */
export function requireContactUnreferenced(db: D1Database, contactId: string) {
  return batchGuard(
    db,
    sql`NOT EXISTS (SELECT 1 FROM ${invoices}
      WHERE json_extract(${invoices.snapshotJson}, '$.contact.id') = ${contactId})`,
  )
}

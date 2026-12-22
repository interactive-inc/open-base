import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 保存と同じバッチで最新の版を検査する。利用中で、指定の役割がその日に有効でなければ全体を取り消す。
 * 役割を一度も明示していない取引先は、どの役割でも有効とみなす。
 */
export class RequireActiveParty {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(id: string, role: "customer" | "supplier" | "partner", date: string) {
    return batchGuard(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND (
      json_type(snapshot_json, '$.relationships') IS NULL OR EXISTS (
        SELECT 1 FROM json_each(snapshot_json, '$.relationships') link
        WHERE json_extract(link.value,'$.role') = ${role}
          AND coalesce(json_extract(link.value,'$.starts_on'),${date}) <= ${date}
          AND coalesce(json_extract(link.value,'$.ends_on'),${date}) >= ${date}
      )
    ) FROM ${counterparties}
      WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

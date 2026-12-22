import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  role: "customer" | "supplier" | "partner"
  date: string
}>

/**
 * 取引先が利用中で、指定の役割がその日に有効か。
 * 役割を一度も明示していない取引先は、どの役割でも有効とみなす。
 */
export class IsPartyActive {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND (
      json_type(snapshot_json, '$.relationships') IS NULL OR EXISTS (
        SELECT 1 FROM json_each(snapshot_json, '$.relationships') link
        WHERE json_extract(link.value,'$.role') = ${props.role}
          AND coalesce(json_extract(link.value,'$.starts_on'),${props.date}) <= ${props.date}
          AND coalesce(json_extract(link.value,'$.ends_on'),${props.date}) >= ${props.date}
      )
    ) FROM ${counterparties}
      WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

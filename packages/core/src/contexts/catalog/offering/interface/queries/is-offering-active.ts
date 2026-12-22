import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering/offerings"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  date: string
}>

/** 商品・サービスを、その日に提供しているか。 */
export class IsOfferingActive {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.status') = 'active' AND coalesce(json_extract(snapshot_json,'$.available_from'),${props.date}) <= ${props.date}
    AND coalesce(json_extract(snapshot_json,'$.available_through'),${props.date}) >= ${props.date} FROM ${offerings}
      WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

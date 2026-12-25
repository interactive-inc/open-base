import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  ids: readonly string[]
  date: string
}>

/** 渡した商品・サービスを、その日に全て提供しているか。件数によらず一度に確かめる。 */
export class AreOfferingsActive {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (
   SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) item
   WHERE (SELECT json_extract(snapshot_json,'$.status')='active'
     AND coalesce(json_extract(snapshot_json,'$.available_from'),${props.date})<=${props.date}
     AND coalesce(json_extract(snapshot_json,'$.available_through'),${props.date})>=${props.date}
     FROM ${offerings} WHERE record_id=item.value
     ORDER BY revision DESC LIMIT 1) IS NOT 1
 )`,
    )
  }
}

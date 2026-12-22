import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering/offerings"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  items: readonly { offering_id: string; offering_revision: number; offering_name: string }[]
  date: string
}>

/** 各明細の品名と版が最新で、その日に提供しているか。価格は見積ごとの提示条件なので比べない。 */
export class AreOfferingsCurrent {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    const references = props.items.map((item) => ({
      id: item.offering_id,
      revision: item.offering_revision,
      name: item.offering_name,
    }))

    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (
   SELECT 1 FROM json_each(${JSON.stringify(references)}) item
   WHERE (SELECT revision=json_extract(item.value,'$.revision')
     AND json_extract(snapshot_json,'$.name')=json_extract(item.value,'$.name')
     AND json_extract(snapshot_json,'$.status')='active'
     AND coalesce(json_extract(snapshot_json,'$.available_from'),${props.date})<=${props.date}
     AND coalesce(json_extract(snapshot_json,'$.available_through'),${props.date})>=${props.date}
     FROM ${offerings} WHERE record_id=json_extract(item.value,'$.id')
     ORDER BY revision DESC LIMIT 1) IS NOT 1
 )`,
    )
  }
}

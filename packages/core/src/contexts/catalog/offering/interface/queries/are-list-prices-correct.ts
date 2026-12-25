import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  currency: string
  /** 価格表。無ければ標準価格と比べる。 */
  price_list_id: string | undefined
  items: readonly {
    offering_id: string
    offering_revision: number
    plan_id?: string | undefined
    list_unit_minor?: number | undefined
  }[]
  date: string
}>

/**
 * 各明細が指すプランが商品のその版にあり、書いた価格表の単価が、その通貨と価格表でその日に有効な料金と同じか。プランの無い
 * 明細は見ず、単価の無い明細はプランだけを見る。件数によらず一度に確かめる。
 */
export class AreListPricesCorrect {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (
   SELECT 1 FROM json_each(${JSON.stringify(props.items)}) item
   WHERE json_extract(item.value,'$.plan_id') IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM ${offerings} offering, json_each(offering.snapshot_json,'$.plans') plan
     WHERE offering.record_id=json_extract(item.value,'$.offering_id')
       AND offering.revision=json_extract(item.value,'$.offering_revision')
       AND json_extract(plan.value,'$.id')=json_extract(item.value,'$.plan_id')
       AND (json_extract(item.value,'$.list_unit_minor') IS NULL OR EXISTS (
         SELECT 1 FROM json_each(plan.value,'$.prices') price
         WHERE json_extract(price.value,'$.currency')=${props.currency}
           AND json_extract(price.value,'$.price_list_id') IS ${props.price_list_id ?? null}
           AND json_extract(price.value,'$.starts_on')<=${props.date}
           AND coalesce(json_extract(price.value,'$.ends_on'),${props.date})>=${props.date}
           AND json_extract(price.value,'$.amount_minor')=json_extract(item.value,'$.list_unit_minor')
       ))
   )
 )`,
    )
  }
}

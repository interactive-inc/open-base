import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { priceListRevisions as priceLists } from "@open-base/core/database/schema/catalog/offering"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ id: string }>

/** 価格表が、新しい見積に使えるものか。 */
export class IsPriceListActive {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(SELECT json_extract(snapshot_json, '$.status') = 'active' FROM ${priceLists}
      WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1) IS 1`,
    )
  }
}

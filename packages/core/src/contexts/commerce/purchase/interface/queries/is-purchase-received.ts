import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions as purchases } from "@open-base/core/database/schema/commerce/purchase/purchases"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
}>

/** 購買が受領の後か。検収の結果とやり直しは見ず、取り消した購買と受領の前の購買は false。 */
export class IsPurchaseReceived {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(SELECT json_extract(snapshot_json, '$.status') IN ('received', 'redo', 'accepted')
      FROM ${purchases} WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1) IS 1`,
    )
  }
}

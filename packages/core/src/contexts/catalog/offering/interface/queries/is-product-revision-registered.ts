import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { offeringCatalogRevisions as offerings } from "@open-base/core/database/schema/catalog/offering/offerings"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  revision: number
}>

/** 商品のその版が台帳にあり、物品の種別か。提供している期間は見ない。 */
export class IsProductRevisionRegistered {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${offerings}
      WHERE record_id = ${props.id} AND revision = ${props.revision}
        AND json_extract(snapshot_json, '$.type') = 'product')`,
    )
  }
}

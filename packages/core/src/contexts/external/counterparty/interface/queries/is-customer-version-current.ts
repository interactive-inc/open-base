import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  revision: number
  name: string
}>

/** 取引先の名前と版が最新か。 */
export class IsCustomerVersionCurrent {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
 SELECT revision=${props.revision} AND json_extract(snapshot_json,'$.name')=${props.name}
 FROM ${counterparties} WHERE record_id=${props.id} ORDER BY revision DESC LIMIT 1
 ) IS 1`,
    )
  }
}

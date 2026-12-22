import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
  revision: number
  name: string
}>

export class RequireCustomerVersion {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`(
 SELECT revision=${props.revision} AND json_extract(snapshot_json,'$.name')=${props.name}
 FROM ${counterparties} WHERE record_id=${props.id} ORDER BY revision DESC LIMIT 1
 ) IS 1`,
    )
  }
}

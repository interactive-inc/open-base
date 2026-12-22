import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

export class RequireCustomerVersion {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(id: string, revision: number, name: string) {
    return batchGuard(
      this.c.env.DB,
      sql`(
 SELECT revision=${revision} AND json_extract(snapshot_json,'$.name')=${name}
 FROM ${counterparties} WHERE record_id=${id} ORDER BY revision DESC LIMIT 1
 ) IS 1`,
    )
  }
}

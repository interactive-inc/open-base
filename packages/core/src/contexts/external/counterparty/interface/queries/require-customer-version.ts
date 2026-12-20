import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

export function requireCustomerVersion(db: D1Database, id: string, revision: number, name: string) {
  return batchGuard(
    db,
    sql`(
 SELECT revision=${revision} AND json_extract(snapshot_json,'$.name')=${name}
 FROM ${counterparties} WHERE record_id=${id} ORDER BY revision DESC LIMIT 1
 ) IS 1`,
  )
}

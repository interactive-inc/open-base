import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty"

/** 取引先の最新の版を、拡張の結合に公開する列だけで読む文。理由や取引条件は含めない。 */
export class CurrentCustomerExtensions {
  execute() {
    return sql`SELECT c.record_id,c.revision,
json_extract(c.snapshot_json,'$.name') AS name,json_extract(c.snapshot_json,'$.status') AS status
FROM ${counterparties} c WHERE c.revision=(SELECT max(v.revision) FROM ${counterparties} v WHERE v.record_id=c.record_id)`
  }
}

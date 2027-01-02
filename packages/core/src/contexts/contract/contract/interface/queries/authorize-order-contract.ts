import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/contract/contract"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
  revision: number
  customerId: string
  currency: string
  date: string
}>

/** 受注を確定する日に有効な顧客契約の最新版だけを結ぶ。同時変更があれば受注も保存しない。 */
export class AuthorizeOrderContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const valid = sql`(SELECT revision=${props.revision}
 AND json_extract(snapshot_json,'$.counterparty_id')=${props.customerId}
 AND json_extract(snapshot_json,'$.counterparty_role')='customer'
 AND json_extract(snapshot_json,'$.status')='active'
 AND json_extract(snapshot_json,'$.concluded_on')<=${props.date}
 AND json_extract(snapshot_json,'$.starts_on')<=${props.date}
 AND coalesce(json_extract(snapshot_json,'$.ends_on'),${props.date})>=${props.date}
 AND coalesce(json_extract(snapshot_json,'$.pricing.currency'),${props.currency})=${props.currency}
 FROM ${contracts} WHERE record_id=${props.id} ORDER BY revision DESC LIMIT 1) IS 1`

    return (await checkCondition(this.c.env.DB, valid))
      ? { ...props, guard: batchGuard(this.c.env.DB, valid) }
      : null
  }
}

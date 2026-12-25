import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  counterpartyId: string
}>

/**
 * その取引先と締結した、こちらが支払いを受ける側の契約か。最後の請求と計上は契約が終わった後になるので、終了した契約も真にする。
 * 締結前の契約と取り消した契約は、合意した内容が無いので偽。仕入先との契約は、こちらが支払う側なので偽。
 */
export class IsCustomerContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.counterparty_id') = ${props.counterpartyId}
        AND json_extract(snapshot_json, '$.counterparty_role') != 'supplier'
        AND json_extract(snapshot_json, '$.status') IN ('active', 'terminated')
      FROM ${contracts} WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

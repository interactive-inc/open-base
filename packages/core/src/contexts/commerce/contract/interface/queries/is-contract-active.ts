import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  contract: Readonly<{ id: string; revision: number }>
  counterpartyId: string
  date: string
}>

/**
 * 指定の版がその取引先と締結した契約で、最新の版が有効で、その日が契約の期間の中にあるか。締結前の版を指していれば、その後に
 * 締結していても、合意していない内容を指すので false。
 */
export class IsContractActive {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.counterparty_id') = ${props.counterpartyId}
        AND json_extract(snapshot_json, '$.status') = 'active'
      FROM ${contracts} WHERE record_id = ${props.contract.id} AND revision = ${props.contract.revision}
    ) IS 1 AND (
      SELECT json_extract(snapshot_json, '$.status') = 'active'
        AND json_extract(snapshot_json, '$.starts_on') <= ${props.date}
        AND coalesce(json_extract(snapshot_json, '$.ends_on'), ${props.date}) >= ${props.date}
      FROM ${contracts} WHERE record_id = ${props.contract.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

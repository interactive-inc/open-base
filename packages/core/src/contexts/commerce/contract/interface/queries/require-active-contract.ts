import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract/contracts"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  contract: Readonly<{ id: string; revision: number }>
  counterpartyId: string
  date: string
}>

/**
 * 保存と同じバッチで契約を検査する。指定の版がその取引先との契約で、最新の版が有効で、
 * その日が契約の期間の中になければ全体を取り消す。
 */
export class RequireActiveContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.counterparty_id') = ${props.counterpartyId}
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

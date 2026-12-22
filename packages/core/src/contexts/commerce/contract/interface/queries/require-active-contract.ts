import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract/contracts"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 保存と同じバッチで契約を検査する。指定の版がその取引先との契約で、最新の版が有効で、
 * その日が契約の期間の中になければ全体を取り消す。
 */
export class RequireActiveContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(
    contract: Readonly<{ id: string; revision: number }>,
    counterpartyId: string,
    date: string,
  ) {
    return batchGuard(
      this.c.env.DB,
      sql`(
      SELECT json_extract(snapshot_json, '$.counterparty_id') = ${counterpartyId}
      FROM ${contracts} WHERE record_id = ${contract.id} AND revision = ${contract.revision}
    ) IS 1 AND (
      SELECT json_extract(snapshot_json, '$.status') = 'active'
        AND json_extract(snapshot_json, '$.starts_on') <= ${date}
        AND coalesce(json_extract(snapshot_json, '$.ends_on'), ${date}) >= ${date}
      FROM ${contracts} WHERE record_id = ${contract.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

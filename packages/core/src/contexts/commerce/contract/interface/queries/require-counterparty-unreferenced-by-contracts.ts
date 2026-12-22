import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract/contracts"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  counterpartyId: string
}>

/**
 * 取引先を消すときに、削除と同じバッチで契約の参照を検査する。契約のどの版も取引先を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export class RequireCounterpartyUnreferencedByContracts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${contractCatalogRevisions}
      WHERE json_extract(${contractCatalogRevisions.snapshotJson}, '$.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}

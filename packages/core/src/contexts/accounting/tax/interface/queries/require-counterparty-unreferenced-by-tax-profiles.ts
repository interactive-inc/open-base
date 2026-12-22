import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { taxProfileRevisions } from "@open-base/core/database/schema/accounting/tax/taxes"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  counterpartyId: string
}>

/**
 * 取引先を消すときに、削除と同じバッチで消費税の登録情報の参照を検査する。消費税の登録情報のどの版も取引先を指していなければ通し、一つでも
 * 指していれば全体を取り消す。
 */
export class RequireCounterpartyUnreferencedByTaxProfiles {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${taxProfileRevisions}
      WHERE json_extract(${taxProfileRevisions.snapshotJson}, '$.subject.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}

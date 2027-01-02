import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bankAccountRevisions as accounts } from "@open-base/core/database/schema/external/bank-account"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  revision: number
  counterpartyId: string
}>

/** その取引先に払う口座として使えるか。指した版が最新で、使用中のときだけ真を返す。番号を直した口座へ、前の番号で払わないため。 */
export class IsBankAccountPayable {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(this.c.env.DB, this.condition(props))
  }

  guard(props: Props) {
    return batchGuard(this.c.env.DB, this.condition(props))
  }

  private condition(props: Props) {
    return sql`(SELECT revision = ${props.revision}
          AND json_extract(snapshot_json, '$.status') = 'active'
          AND json_extract(snapshot_json, '$.counterparty_id') = ${props.counterpartyId}
        FROM ${accounts} WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1) IS 1`
  }
}

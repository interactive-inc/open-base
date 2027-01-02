import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { taxProfileRevisions as profiles } from "@open-base/core/database/schema/accounting/tax"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ id: string; revision: number }>

/** 計算に使った登録情報の版が最新で、取り消していないか。 */
export class IsTaxProfileVersionCurrent {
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
    return sql`(
      SELECT revision = ${props.revision} AND json_extract(snapshot_json, '$.status') = 'active'
      FROM ${profiles} WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`
  }
}

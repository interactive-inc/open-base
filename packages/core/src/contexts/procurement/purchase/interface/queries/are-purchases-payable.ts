import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { purchaseCatalogRevisions as purchases } from "@open-base/core/database/schema/procurement/purchase"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ ids: readonly string[]; counterpartyId: string }>

/**
 * どの購買も、その取引先にこれから払えるか。発注した後で、取り消しておらず、まだ支払を記録していない購買だけを数える。発注の前の
 * 購買は、買う承認を受けていないので払えない。無い購買と、相手の違う購買は区別しない。
 */
export class ArePurchasesPayable {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(this.c.env.DB, this.condition(props))
  }

  /** 支払依頼の保存直前にも、同じ取引先への支払がまだ可能かを確かめる。 */
  guard(props: Props) {
    return batchGuard(this.c.env.DB, this.condition(props))
  }

  private condition(props: Props) {
    return sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
        WHERE (SELECT json_extract(snapshot_json, '$.status') IN ('ordered', 'received', 'redo', 'accepted')
            AND json_extract(snapshot_json, '$.payment') IS NULL
            AND json_extract(snapshot_json, '$.counterparty_id') = ${props.counterpartyId}
          FROM ${purchases} WHERE record_id = wanted.value ORDER BY revision DESC LIMIT 1) IS NOT 1)`
  }
}

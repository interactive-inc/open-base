import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { taxProfileRevisions } from "@open-base/core/database/schema/accounting/tax/taxes"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 消費税の登録情報のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByTaxProfiles {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${taxProfileRevisions}
      WHERE json_extract(${taxProfileRevisions.snapshotJson}, '$.subject.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}

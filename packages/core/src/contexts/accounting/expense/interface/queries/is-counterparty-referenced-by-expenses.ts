import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { expenseRevisions } from "@open-base/core/database/schema/accounting/expense/expenses"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 経費のどれかの版が取引先を指しているか。 */
export class IsCounterpartyReferencedByExpenses {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${expenseRevisions}
      WHERE json_extract(${expenseRevisions.snapshotJson}, '$.payee.counterparty.id') = ${props.counterpartyId})`,
    )
  }
}

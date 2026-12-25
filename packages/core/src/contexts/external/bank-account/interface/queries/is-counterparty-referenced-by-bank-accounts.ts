import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bankAccountRevisions as accounts } from "@open-base/core/database/schema/external/bank-account"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ counterpartyId: string }>

/** 取引先を、口座が持ち主として指しているか。持ち主は最初の版から変えないので、どの版で確かめても同じ。 */
export class IsCounterpartyReferencedByBankAccounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${accounts} WHERE json_extract(${accounts.snapshotJson}, '$.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}

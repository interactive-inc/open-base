import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { creditLimitRevisions as limits } from "@open-base/core/database/schema/external/credit-limit"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ counterpartyId: string }>

/** 取引先を、与信の限度額か申請が指しているか。取引先は最初の版から変えないので、どの版で確かめても同じ。 */
export class IsCounterpartyReferencedByCreditLimits {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${limits} WHERE json_extract(${limits.snapshotJson}, '$.counterparty_id') = ${props.counterpartyId})`,
    )
  }
}

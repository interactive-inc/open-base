import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { revenueScheduleRevisions as schedules } from "@open-base/core/database/schema/accounting/revenue"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ counterpartyId: string }>

/** 取引先を、売上の計上が相手として指しているか。相手は最初の版から変えないので、どの版で確かめても同じ。 */
export class IsCounterpartyReferencedByRevenueSchedules {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${schedules}
        WHERE json_extract(${schedules.snapshotJson}, '$.counterparty.id') = ${props.counterpartyId})`,
    )
  }
}

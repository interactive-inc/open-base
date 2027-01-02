import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { laborRateRevisions as rates } from "@open-base/core/database/schema/profitability/profitability"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ projectId: string }>

/** 時間単価のどれかの版が、案件を指しているか。 */
export class IsProjectReferencedByLaborRates {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${rates}
        WHERE json_extract(${rates.snapshotJson}, '$.project_id') = ${props.projectId})`,
    )
  }
}

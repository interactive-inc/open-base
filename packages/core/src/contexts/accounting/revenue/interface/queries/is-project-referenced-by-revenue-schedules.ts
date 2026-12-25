import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { revenueScheduleRevisions as schedules } from "@open-base/core/database/schema/accounting/revenue"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ projectId: string }>

/** 案件を、売上の計上が元の記録として指しているか。元の記録は最初の版から変えないので、最初の版だけを見る。 */
export class IsProjectReferencedByRevenueSchedules {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${schedules}
        WHERE ${schedules.revision} = 1
          AND json_extract(${schedules.snapshotJson}, '$.basis.id') = ${props.projectId}
          AND json_extract(${schedules.snapshotJson}, '$.basis.type') = 'project')`,
    )
  }
}

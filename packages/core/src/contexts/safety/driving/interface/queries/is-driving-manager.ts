import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { drivingManagerRevisions as managers } from "@open-base/core/database/schema/safety/driving/driving"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  employeeId: string
  date: string
}>

/** 従業員がその日に、安全運転管理者か副安全運転管理者に選任されているか。取り消した選任と解任の後は false。 */
export class IsDrivingManager {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${managers} current
      WHERE json_extract(current.snapshot_json, '$.employee_id') = ${props.employeeId}
        AND json_extract(current.snapshot_json, '$.status') = 'designated'
        AND json_extract(current.snapshot_json, '$.starts_on') <= ${props.date}
        AND coalesce(json_extract(current.snapshot_json, '$.ends_on'), ${props.date}) >= ${props.date}
        AND current.revision = (SELECT max(latest.revision) FROM ${managers} latest
          WHERE latest.record_id = current.record_id))`,
    )
  }
}

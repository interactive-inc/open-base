import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shiftCatalogRevisions as shifts } from "@open-base/core/database/schema/attendance/shift/shifts"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  ids: readonly string[]
  employeeId: string
}>

/** 指した勤務の記録が、すべて台帳にあってその従業員のものか。勤務の時間は返さない。 */
export class AreShiftsOfEmployee {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) item
      WHERE NOT EXISTS (SELECT 1 FROM ${shifts}
        WHERE record_id = item.value
          AND json_extract(snapshot_json, '$.employee_id') = ${props.employeeId}))`,
    )
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shiftCatalogRevisions as shifts } from "@open-base/core/database/schema/attendance/shift"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  ids: readonly string[]
  revisions: readonly number[]
  from: string
  to: string
  employeeId: string
}>

/** 指した勤務の記録が、すべて台帳にあってその従業員のものか。勤務の時間は返さない。 */
export class AreShiftsOfEmployee {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const condition = sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) item
      WHERE NOT EXISTS (SELECT 1 FROM ${shifts}
        WHERE record_id = item.value
          AND revision=json_extract(${JSON.stringify(props.revisions)},'$[' || item.key || ']')
          AND revision=(SELECT max(latest.revision) FROM ${shifts} latest WHERE latest.record_id=item.value)
          AND json_extract(snapshot_json,'$.status') IN ('recorded','closed')
          AND json_extract(snapshot_json,'$.pending') IS NULL
          AND json_extract(snapshot_json,'$.business_date') BETWEEN ${props.from} AND ${props.to}
          AND json_extract(snapshot_json, '$.employee_id') = ${props.employeeId}))`

    if (
      props.ids.length !== props.revisions.length ||
      !(await checkCondition(this.c.env.DB, condition))
    ) {
      return null
    }

    return batchGuard(this.c.env.DB, condition)
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { scheduleCatalogRevisions as schedules } from "@open-base/core/database/schema/attendance/schedule"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  /** 集計する最初の月と最後の月（YYYY-MM）。 */
  from: string
  to: string
  employeeId?: string
}>

const rowSchema = z.strictObject({
  employee_id: z.string(),
  month: z.string(),
  overtime_approved_ms: z.number().int(),
  overtime_waiting_count: z.number().int(),
})

/**
 * 従業員と月ごとの、承認を反映した時間外の長さと、まだ反映していない時間外の申請の数を、最新の版から読む。予定と
 * 取り消した申請は数えない。読む権限と開示の記録は入口が持つ。
 */
export class ReadOvertimeMonthTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const results = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        // julianday の差は小数の日なので、ミリ秒に丸めて戻す。
        sql`WITH latest AS (
          SELECT json_extract(s.snapshot_json,'$.employee_id') AS employee_id,
            substr(json_extract(s.snapshot_json,'$.business_date'),1,7) AS month,
            json_extract(s.snapshot_json,'$.status') AS status,
            CAST(round((julianday(json_extract(s.snapshot_json,'$.ends_at'))
              -julianday(json_extract(s.snapshot_json,'$.starts_at')))*86400000) AS INTEGER) AS length_ms
          FROM ${schedules} s
          WHERE json_extract(s.snapshot_json,'$.business_date')>=${`${props.from}-01`}
            AND json_extract(s.snapshot_json,'$.business_date')<=${`${props.to}-31`}
            AND s.revision=(SELECT max(revision) FROM ${schedules} WHERE record_id=s.record_id)
            ${
              props.employeeId === undefined
                ? sql``
                : sql`AND json_extract(s.snapshot_json,'$.employee_id')=${props.employeeId}`
            }
        )
        SELECT employee_id, month,
          sum(CASE status WHEN 'approved' THEN length_ms ELSE 0 END) AS overtime_approved_ms,
          sum(status='requested') AS overtime_waiting_count
        FROM latest WHERE status IN ('approved','requested') GROUP BY employee_id, month`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    return z.array(rowSchema).parse(results[0]?.results)
  }
}

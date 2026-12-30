import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { shiftCatalogRevisions as shifts } from "@open-base/core/database/schema/attendance/shift"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  /** 集計する最初の月と最後の月（YYYY-MM）。 */
  from: string
  to: string
  employeeId?: string
  /** 会社の今日。前の日までに退勤していない勤務を、打刻の漏れに数える。 */
  today: string
}>

const rowSchema = z.strictObject({
  employee_id: z.string(),
  month: z.string(),
  days: z.number().int(),
  worked_ms: z.number().int(),
  over_ms: z.number().int(),
  unclosed_count: z.number().int(),
  missing_count: z.number().int(),
})

/** 従業員と月ごとの勤務の合計を、最新の版から読む。取り消した勤務は数えない。読む権限と開示の記録は入口が持つ。 */
export class ReadShiftMonthTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /**
   * 同じ日の勤務は一日にまとめてから、8時間を超えた分と、締めていない日を数える。働いた日数と時間は、退勤して時間の
   * 決まった勤務だけを数える。打刻の漏れは、勤務ごとに数える。
   */
  async execute(props: Props) {
    const results = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`WITH latest AS (
          SELECT json_extract(s.snapshot_json,'$.employee_id') AS employee_id,
            json_extract(s.snapshot_json,'$.business_date') AS business_date,
            json_extract(s.snapshot_json,'$.status') AS status,
            json_extract(s.snapshot_json,'$.worked_ms') AS worked_ms
          FROM ${shifts} s
          WHERE json_extract(s.snapshot_json,'$.business_date')>=${`${props.from}-01`}
            AND json_extract(s.snapshot_json,'$.business_date')<=${`${props.to}-31`}
            AND s.revision=(SELECT max(revision) FROM ${shifts} WHERE record_id=s.record_id)
            ${
              props.employeeId === undefined
                ? sql``
                : sql`AND json_extract(s.snapshot_json,'$.employee_id')=${props.employeeId}`
            }
        ), days AS (
          SELECT employee_id, business_date, coalesce(sum(worked_ms),0) AS worked_ms,
            max(status='recorded') AS unclosed_count,
            sum(status='missing' OR (status IN ('working','break') AND business_date<${props.today})) AS missing_count
          FROM latest WHERE status<>'void' GROUP BY employee_id, business_date
        )
        SELECT employee_id, substr(business_date,1,7) AS month, sum(worked_ms>0) AS days,
          sum(worked_ms) AS worked_ms, sum(max(worked_ms-28800000,0)) AS over_ms,
          sum(unclosed_count) AS unclosed_count, sum(missing_count) AS missing_count
        FROM days GROUP BY employee_id, month`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    return z.array(rowSchema).parse(results[0]?.results)
  }
}

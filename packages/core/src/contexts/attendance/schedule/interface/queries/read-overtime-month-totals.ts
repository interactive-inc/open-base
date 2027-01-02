import { groupBy } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { scheduleCatalogRevisions as schedules } from "@open-base/core/database/schema/attendance/schedule"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  from: string
  to: string
  employeeId?: string
}>

const rowSchema = z.strictObject({
  employee_id: z.string(),
  business_date: z.iso.date(),
  id: z.string(),
  revision: z.number().int().positive(),
  status: z.enum(["planned", "requested", "approved"]),
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
})

/** 実績と同じバッチで予定と時間外申請の最新版を読み、承認した時間だけを足す。 */
export class ReadOvertimeMonthTotals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(props: Props) {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT s.record_id AS id, s.revision,
        json_extract(s.snapshot_json,'$.employee_id') AS employee_id,
        json_extract(s.snapshot_json,'$.business_date') AS business_date,
        json_extract(s.snapshot_json,'$.status') AS status,
        json_extract(s.snapshot_json,'$.starts_at') AS starts_at,
        json_extract(s.snapshot_json,'$.ends_at') AS ends_at
      FROM ${schedules} s
      WHERE json_extract(s.snapshot_json,'$.business_date') BETWEEN ${props.from + "-01"} AND ${props.to + "-31"}
        AND json_extract(s.snapshot_json,'$.status')<>'cancelled'
        AND s.revision=(SELECT max(revision) FROM ${schedules} WHERE record_id=s.record_id)
        ${props.employeeId === undefined ? sql`` : sql`AND json_extract(s.snapshot_json,'$.employee_id')=${props.employeeId}`}
      ORDER BY business_date, s.record_id`,
    )
  }

  read(results: unknown) {
    const months = groupBy(
      z.array(rowSchema).parse(results),
      (row) => `${row.employee_id}:${row.business_date.slice(0, 7)}`,
    )

    return Array.from(months.values(), (rows) => ({
      employee_id: rows[0]!.employee_id,
      month: rows[0]!.business_date.slice(0, 7),
      overtime_approved_ms: rows.reduce(
        (sum, row) =>
          row.status === "approved"
            ? sum + Date.parse(row.ends_at) - Date.parse(row.starts_at)
            : sum,
        0,
      ),
      overtime_waiting_count: rows.filter((row) => row.status === "requested").length,
      schedules: rows.map((row) => ({
        id: row.id,
        revision: row.revision,
        business_date: row.business_date,
        status: row.status,
        starts_at: row.starts_at,
        ends_at: row.ends_at,
      })),
    }))
  }
}

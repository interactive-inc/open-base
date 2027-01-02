import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { leaveCatalogRevisions as leaves } from "@open-base/core/database/schema/attendance/leave"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { groupBy, lastDayOfMonth } from "@open-base/core/lib/utils"

type Props = Readonly<{
  from: string
  to: string
  employeeId?: string
}>

const rowSchema = z.strictObject({
  employee_id: z.string(),
  id: z.string(),
  revision: z.number().int().positive(),
  starts_at: z.iso.datetime(),
  ends_at: z.iso.datetime(),
})

/** 勤務予定の全期間を取得済みの休暇で説明できるか照合する。理由や種別は読まない。 */
export class ReadAttendanceLeaves {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(props: Props) {
    // 出勤日の現地時刻とUTCの日付差は前後一日まで。月初より前に始まった休暇も対象。
    const lower = new Date(Date.parse(props.from + "-01") - 86400000).toISOString()

    const upper =
      props.to === "9999-12"
        ? "~"
        : new Date(Date.parse(lastDayOfMonth(props.to)) + 2 * 86400000).toISOString()

    return toD1Statement(
      this.c.env.DB,
      sql`SELECT s.record_id AS id, s.revision,
        json_extract(s.snapshot_json,'$.employee_id') AS employee_id,
        json_extract(s.snapshot_json,'$.starts_at') AS starts_at,
        json_extract(s.snapshot_json,'$.ends_at') AS ends_at
      FROM ${leaves} s
      WHERE json_extract(s.snapshot_json,'$.status')='taken'
        AND json_extract(s.snapshot_json,'$.starts_at')<${upper}
        AND json_extract(s.snapshot_json,'$.ends_at')>${lower}
        AND s.revision=(SELECT max(revision) FROM ${leaves} WHERE record_id=s.record_id)
        ${props.employeeId === undefined ? sql`` : sql`AND json_extract(s.snapshot_json,'$.employee_id')=${props.employeeId}`}
      ORDER BY starts_at`,
    )
  }

  read(results: unknown) {
    const byEmployee = groupBy(z.array(rowSchema).parse(results), (row) => row.employee_id)

    return (employeeId: string, start: string, end: string) => {
      const records = []
      let until = start

      for (const leave of byEmployee.get(employeeId) ?? []) {
        if (leave.ends_at <= until) {
          continue
        }

        if (leave.starts_at > until) {
          break
        }

        records.push({ id: leave.id, revision: leave.revision })
        until = leave.ends_at

        if (until >= end) {
          return records
        }
      }

      return []
    }
  }
}

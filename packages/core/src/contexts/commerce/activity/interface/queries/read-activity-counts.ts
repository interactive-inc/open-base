import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql } from "drizzle-orm"
import { z } from "zod"
import { activityRecords as records } from "@open-base/core/database/schema/commerce/activity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  owner_employee_id: z.string().nullable(),
  channel: z.enum(["call", "email", "meeting", "visit", "task", "other"]),
  status: z.enum(["planned", "done", "cancelled"]),
  outcome: z.enum(["connected", "absent", "unanswered", "refused"]).nullable(),
  count: z.number(),
})

type Props = Readonly<{
  from?: string | undefined
  to?: string | undefined
  owner_employee_id?: string | undefined
}>

/**
 * 期間の活動を、担当、種類、状態、電話の結果ごとに数える。担当ごとの電話の件数とつながった割合を比べるときに使う。
 * 担当の無い活動は、担当を null にして数える。
 */
export class ReadActivityCounts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const filter = and(
      props.from === undefined ? undefined : sql`${records.activityOn} >= ${props.from}`,
      props.to === undefined ? undefined : sql`${records.activityOn} <= ${props.to}`,
      props.owner_employee_id === undefined
        ? undefined
        : sql`${records.ownerEmployeeId} = ${props.owner_employee_id}`,
    )

    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT owner_employee_id, channel, status, outcome, count(*) AS count
            FROM ${records} WHERE ${filter ?? sql`1`}
            GROUP BY owner_employee_id, channel, status, outcome
            ORDER BY owner_employee_id, channel, status, outcome`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => rowSchema.parse(row))
  }
}

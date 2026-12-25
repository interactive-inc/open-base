import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  activityRecords as records,
  activityReferences as references,
} from "@open-base/core/database/schema/commerce/activity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({
  type: z.enum([
    "person",
    "organization",
    "lead",
    "opportunity",
    "contract",
    "campaign",
    "employee",
  ]),
  id: z.string(),
  last_on: z.string().nullable(),
  next_on: z.string().nullable(),
  counts: z
    .string()
    .transform((value) => JSON.parse(value) as unknown)
    .pipe(
      z.array(
        z.strictObject({
          channel: z.enum(["call", "email", "meeting", "visit", "task", "other"]),
          status: z.enum(["planned", "done", "cancelled"]),
          outcome: z.enum(["connected", "absent", "unanswered", "refused"]).nullable(),
          count: z.number(),
        }),
      ),
    ),
})

type Props = Readonly<{
  references: ReadonlyArray<Pick<z.infer<typeof rowSchema>, "type" | "id">>
  /** この日以後の活動だけを見る。つながらなかった電話を、ある日から数え直すときに使う。 */
  from?: string | undefined
}>

/**
 * 指す記録ごとの、済みの最後の日（`last_on`）、予定の一番早い日（`next_on`）、種類と状態と電話の結果ごとの件数。過ぎた
 * まま残っている予定も、まだ済んでいないので `next_on` に数える。活動の無い記録は、日を null、件数を空にする。
 */
export class ReadActivitySummaries {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const period =
      props.from === undefined ? sql`` : sql` AND reference.activity_on >= ${props.from}`

    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT type, id,
              max(last_on) FILTER (WHERE status = 'done') AS last_on,
              min(first_on) FILTER (WHERE status = 'planned') AS next_on,
              json_group_array(json_object('channel', channel, 'status', status, 'outcome', outcome, 'count', count))
                FILTER (WHERE count > 0) AS counts
            FROM (
              SELECT wanted.type, wanted.id, record.channel, record.status, record.outcome,
                count(record.id) AS count, min(record.activity_on) AS first_on, max(record.activity_on) AS last_on
              FROM (
                SELECT DISTINCT json_extract(value, '$.type') AS type, json_extract(value, '$.id') AS id
                FROM json_each(${JSON.stringify(props.references)})
              ) wanted
              LEFT JOIN ${references} reference
                ON reference.type = wanted.type AND reference.record_id = wanted.id${period}
              LEFT JOIN ${records} record ON record.id = reference.activity_id
              GROUP BY wanted.type, wanted.id, record.channel, record.status, record.outcome
            )
            GROUP BY type, id ORDER BY type, id`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => rowSchema.parse(row))
  }
}

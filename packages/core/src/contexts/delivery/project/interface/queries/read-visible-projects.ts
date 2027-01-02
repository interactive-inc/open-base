import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import {
  projectRecords as records,
  projectRevisions as revisions,
} from "@open-base/core/database/schema/delivery/project"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"

const rowSchema = z.object({
  id: z.string(),
  revision: z.number(),
  name: z.string(),
  status: z.enum(["planned", "active", "completed", "cancelled"]),
  order_id: z.string().nullable(),
  line_number: z.number().nullable(),
  quantity: z.number().nullable(),
})

type Props = Readonly<{
  id?: string | undefined
  status?: z.infer<typeof rowSchema>["status"] | undefined
  offset: number
  limit: number
}>

/** 本人が見られる案件の最新の版と、引き受けた受注の明細。責任者と担当者に限定した案件は、その人だけに返す。 */
export class ReadVisibleProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const hidden = new HiddenProjectIdsSql().execute({
      employeeId: this.c.var.revisions.employeeId,
    })

    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT current.record_id AS id, current.revision,
          json_extract(current.snapshot_json, '$.name') AS name,
          json_extract(current.snapshot_json, '$.status') AS status,
          json_extract(current.snapshot_json, '$.allocation.order_id') AS order_id,
          json_extract(current.snapshot_json, '$.allocation.line_number') AS line_number,
          json_extract(current.snapshot_json, '$.allocation.quantity') AS quantity
        FROM ${revisions} current JOIN ${records} record ON record.id = current.record_id
        WHERE record.kind = 'project'
          AND current.revision = (SELECT max(revision) FROM ${revisions} WHERE record_id = current.record_id)
          ${props.id === undefined ? sql`` : sql`AND current.record_id = ${props.id}`}
          ${props.status === undefined ? sql`` : sql`AND json_extract(current.snapshot_json, '$.status') = ${props.status}`}
          AND current.record_id NOT IN (${hidden})
        ORDER BY current.record_id LIMIT ${props.limit} OFFSET ${props.offset}`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}

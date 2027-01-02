import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { projectRevisions as revisions } from "@open-base/core/database/schema/delivery/project"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ project_id: z.string(), worked_on: z.string(), minutes: z.number() })

type Props = Readonly<{ projectIds: readonly string[] }>

/** 案件の工数を、作業日ごとの分で返す。取り消した工数は数えず、誰の工数かは返さない。 */
export class ReadProjectEfforts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT current.project_id, json_extract(current.snapshot_json, '$.worked_on') AS worked_on,
          sum(json_extract(current.snapshot_json, '$.minutes')) AS minutes
        FROM ${revisions} current
        WHERE current.project_id IN (SELECT value FROM json_each(${JSON.stringify(props.projectIds)}))
          AND current.revision = (SELECT max(revision) FROM ${revisions} WHERE record_id = current.record_id)
          AND json_extract(current.snapshot_json, '$.status') = 'recorded'
        GROUP BY 1, 2 ORDER BY 1, 2`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}

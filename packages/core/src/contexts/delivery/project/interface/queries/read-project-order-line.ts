import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { projectRevisions } from "@open-base/core/database/schema/delivery/project"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ order_id: z.string(), line_number: z.number() })

type Props = Readonly<{ projectId: string }>

/**
 * 案件が引き受けた受注の明細。受注から作っていない案件と、無い案件は null。引き受けた明細は最初の版から変えないので、最初の版で
 * 読む。
 */
export class ReadProjectOrderLine {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT json_extract(snapshot_json, '$.allocation.order_id') AS order_id,
          json_extract(snapshot_json, '$.allocation.line_number') AS line_number
        FROM ${projectRevisions}
        WHERE record_id = ${props.projectId} AND revision = 1
          AND json_extract(snapshot_json, '$.allocation.order_id') IS NOT NULL`,
    ).first()

    return row ? rowSchema.parse(row) : null
  }
}

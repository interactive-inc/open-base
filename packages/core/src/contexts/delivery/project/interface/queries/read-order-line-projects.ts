import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRevisions } from "@open-base/core/database/schema/delivery/project"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ orderId: string; lineNumber: number }>

/**
 * 受注の明細を引き受けた案件の識別子。取り消した案件も返す。取り消す前に残した記録が、案件を指していることがあるため。
 */
export class ReadOrderLineProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const projects = await toD1Statement(
      this.c.env.DB,
      sql`SELECT record_id AS id FROM ${projectRevisions}
        WHERE revision = 1
          AND json_extract(snapshot_json, '$.allocation.order_id') = ${props.orderId}
          AND json_extract(snapshot_json, '$.allocation.line_number') = ${props.lineNumber}`,
    ).all<{ id: string }>()

    return projects.results.map((project) => project.id)
  }
}

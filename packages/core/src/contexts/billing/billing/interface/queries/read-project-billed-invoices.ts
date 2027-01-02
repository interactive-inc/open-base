import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { billingPlanRevisions as plans } from "@open-base/core/database/schema/billing/billing"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.object({ project_id: z.string(), invoice_id: z.string() })

type Props = Readonly<{ projectIds: readonly string[] }>

/** 案件を元にした請求の予定の最新の版で、請求済みの回に結んだ請求書の識別子。手で請求済みにした回は返さない。 */
export class ReadProjectBilledInvoices {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT json_extract(plan.snapshot_json, '$.basis.id') AS project_id,
          json_extract(part.value, '$.invoice_id') AS invoice_id
        FROM ${plans} plan, json_each(plan.snapshot_json, '$.lines') part
        WHERE json_extract(plan.snapshot_json, '$.basis.type') = 'project'
          AND json_extract(plan.snapshot_json, '$.basis.id') IN (
            SELECT value FROM json_each(${JSON.stringify(props.projectIds)}))
          AND json_extract(part.value, '$.status') = 'billed'
          AND json_extract(part.value, '$.invoice_id') IS NOT NULL
          AND plan.revision = (SELECT max(revision) FROM ${plans} WHERE record_id = plan.record_id)`,
    ).all()

    return rows.results.map((row) => rowSchema.parse(row))
  }
}

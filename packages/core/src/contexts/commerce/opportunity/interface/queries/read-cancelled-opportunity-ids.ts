import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { opportunityCatalogRevisions as opportunities } from "@open-base/core/database/schema/commerce/opportunity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した商談のうち、最新の版で取り消しているものの識別子。取り消した商談を新しく指す記録を断るのに使う。 */
export class ReadCancelledOpportunityIds {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<string[]> {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT current.record_id AS id FROM ${opportunities} current
      WHERE current.record_id IN (SELECT value FROM json_each(${JSON.stringify(props.ids)}))
        AND current.revision = (SELECT max(latest.revision) FROM ${opportunities} latest WHERE latest.record_id = current.record_id)
        AND json_extract(current.snapshot_json, '$.status') = 'cancelled'`,
    ).all<{ id: string }>()

    return rows.results.map((row) => row.id)
  }
}

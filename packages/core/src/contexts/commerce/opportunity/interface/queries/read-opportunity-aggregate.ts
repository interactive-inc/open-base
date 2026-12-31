import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { UnprocessableError } from "@open-base/core/lib/errors"
import {
  opportunityCatalogRevisions as opportunities,
  opportunityStageRevisions as stages,
} from "@open-base/core/database/schema/commerce/opportunity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const groups = {
  stage: sql`json_extract(current.snapshot_json, '$.stage_id')`,
  employee: sql`json_extract(current.snapshot_json, '$.owner_employee_id')`,
  department: sql`json_extract(current.snapshot_json, '$.organization_unit_id')`,
  month: sql`substr(json_extract(current.snapshot_json, '$.close_on'),1,7)`,
}
type Conditions = Readonly<{
  from: string
  to: string
  group_by: keyof typeof groups
  outcome?: "open" | "won" | "lost" | undefined
  stage_id?: string | undefined
  owner_employee_id?: string | undefined
  organization_unit_id?: string | undefined
}>

type Props = readonly Conditions[]

const rowSchema = z.object({
  key: z.string().nullable(),
  count: z.number().int().positive(),
  unpriced_count: z.number().int().nonnegative(),
  amount_yen: z.number().int().nonnegative(),
})

/** 商談の期日は会社の暦日。各条件は独立して索引を使い、複数の集計も一回の読取で揃える。 */
export class ReadOpportunityAggregate {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!props.length) {
      return []
    }

    if (
      props.length > 8 ||
      props.some((filter) => {
        const span = Date.parse(filter.to) - Date.parse(filter.from)

        return (
          !Number.isFinite(span) ||
          span < 0 ||
          span > 365 * 86400000 ||
          !Object.hasOwn(groups, filter.group_by)
        )
      })
    ) {
      return new UnprocessableError("invalid_report_range")
    }

    const batch = await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      ...props.map((filter) => toD1Statement(this.c.env.DB, this.statement(filter))),
    ])

    const results = batch.slice(-props.length)

    if (results.some((result) => result.results.length > 100)) {
      return new UnprocessableError("too_many_report_groups")
    }

    const rows = results.map((result) => z.array(rowSchema).safeParse(result.results))

    if (rows.some((row) => !row.success)) {
      return new UnprocessableError("report_amount_out_of_range")
    }

    return rows.map((row) => row.data!)
  }

  private statement(filter: Conditions) {
    return sql`SELECT ${groups[filter.group_by]} AS key, count(*) AS count,
     count(*) - count(json_extract(current.snapshot_json,'$.amount_yen')) AS unpriced_count,
     total(json_extract(current.snapshot_json,'$.amount_yen')) AS amount_yen
     FROM ${opportunities} current
     WHERE json_extract(current.snapshot_json, '$.close_on') BETWEEN ${filter.from} AND ${filter.to}
     AND current.revision=(SELECT max(latest.revision) FROM ${opportunities} latest WHERE latest.record_id=current.record_id)
     AND json_extract(current.snapshot_json,'$.status') IS NOT 'cancelled'
     ${filter.outcome ? sql`AND (SELECT json_extract(stage.snapshot_json,'$.outcome') FROM ${stages} stage WHERE stage.record_id = ${groups.stage} ORDER BY stage.revision DESC LIMIT 1) = ${filter.outcome}` : sql.empty()}
     ${filter.stage_id ? sql`AND ${groups.stage} = ${filter.stage_id}` : sql.empty()}
     ${filter.owner_employee_id ? sql`AND ${groups.employee} = ${filter.owner_employee_id}` : sql.empty()}
     ${filter.organization_unit_id ? sql`AND ${groups.department} = ${filter.organization_unit_id}` : sql.empty()}
     GROUP BY 1 ORDER BY 1 LIMIT 101`
  }
}

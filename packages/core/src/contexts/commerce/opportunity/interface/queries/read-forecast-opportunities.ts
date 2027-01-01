import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { omitKeys } from "@open-base/core/lib/utils"
import {
  opportunityCatalogRevisions as opportunities,
  opportunityStageRevisions as stages,
} from "@open-base/core/database/schema/commerce/opportunity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const rowSchema = z.strictObject({
  id: z.string(),
  revision: z.number().int().positive(),
  stage_id: z.string(),
  stage_name: z.string(),
  outcome: z.enum(["open", "won"]),
  rate: z.number().int().min(0).max(100),
  close_on: z.iso.date(),
  amount_yen: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  partial_won_yen: z.number().int().positive().nullable(),
})

type Props = Readonly<{
  range: Readonly<{ from: string; to: string }>
  /** 商談の担当の従業員か、担当の部署のどれか。`null` なら担当で絞らず、担当の無い商談も返す。 */
  assignee:
    | Readonly<{ employeeId: string }>
    | Readonly<{ organizationUnitIds: ReadonlyArray<string> }>
    | null
}>

/**
 * 営業目標の見込みと実績に使う商談。最新の版の期日が `from` から `to` の日に入り、進行中か受注の段階にいるものを、段階の
 * 最新の名前と確度とともに全て返す。順は決めない。失注の段階の商談と、取り消した商談は返さない。
 */
export class ReadForecastOpportunities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT current.record_id AS id, current.revision AS revision,
        stage.record_id AS stage_id,
        json_extract(stage.snapshot_json, '$.name') AS stage_name,
        json_extract(stage.snapshot_json, '$.outcome') AS outcome,
        json_extract(stage.snapshot_json, '$.probability') AS rate,
        json_extract(current.snapshot_json, '$.close_on') AS close_on,
        json_extract(current.snapshot_json, '$.amount_yen') AS amount_yen,
        json_extract(current.snapshot_json, '$.partial_won_yen') AS partial_won_yen
      FROM ${opportunities} current
      JOIN ${stages} stage ON stage.record_id = json_extract(current.snapshot_json, '$.stage_id')
        AND stage.revision = (SELECT max(head.revision) FROM ${stages} head WHERE head.record_id = stage.record_id)
      WHERE current.revision = (
          SELECT max(latest.revision) FROM ${opportunities} latest WHERE latest.record_id = current.record_id
        )
        AND json_extract(current.snapshot_json, '$.close_on') >= ${props.range.from}
        AND json_extract(current.snapshot_json, '$.close_on') <= ${props.range.to}
        AND json_extract(stage.snapshot_json, '$.outcome') != 'lost'
        AND json_extract(current.snapshot_json, '$.status') IS NOT 'cancelled'
        ${this.assignedTo(props.assignee)}`,
    ).all()

    return rows.results.map((row) => {
      const deal = rowSchema.parse(row)

      return deal.partial_won_yen === null ? omitKeys(deal, ["partial_won_yen"]) : deal
    })
  }

  private assignedTo(assignee: Props["assignee"]) {
    if (assignee === null) {
      return sql``
    }

    if ("employeeId" in assignee) {
      return sql`AND json_extract(current.snapshot_json, '$.owner_employee_id') = ${assignee.employeeId}`
    }

    return sql`AND json_extract(current.snapshot_json, '$.organization_unit_id') IN (
      SELECT value FROM json_each(${JSON.stringify(assignee.organizationUnitIds)})
    )`
  }
}

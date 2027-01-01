import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"
import {
  opportunityCatalogRevisions as opportunities,
  opportunityStageRevisions as stages,
} from "@open-base/core/database/schema/commerce/opportunity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { omitKeys } from "@open-base/core/lib/utils"

const rowSchema = z.strictObject({
  campaign_id: z.string(),
  open: z.number(),
  open_amount_yen: z.number(),
  won: z.number(),
  won_amount_yen: z.number(),
  lost: z.number(),
  lost_amount_yen: z.number(),
})

type Props = Readonly<{
  /** 数えるキャンペーン（`root`）と、その集計に含めるキャンペーン（`id`）の組を選ぶ副問い合わせ。 */
  campaigns: SQL
}>

/**
 * 最新の版がキャンペーンを指す商談の数と、見込みの金額の合計。進行中、受注、失注に分け、キャンペーンの識別子ごとに返す。
 * 一件も無ければ0にし、金額が未定の商談は数だけに入れ、取り消した商談は数えない。終わりの種類は変わらないので、段階の最初の
 * 版で読む。
 */
export class ReadCampaignOpportunities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const outcome = sql`json_extract(stage.snapshot_json, '$.outcome')`
    const amount = sql`json_extract(current.snapshot_json, '$.amount_yen')`

    // 件数は段階で数え、一部受注の金額だけを実績へ移す。
    const partial = sql`coalesce(json_extract(current.snapshot_json, '$.partial_won_yen'),0)`

    // `sum` で足すと、一件も無いときに null になり、桁があふれたときに集計の全体が失敗する。
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT branch.root AS campaign_id,
              count(*) FILTER (WHERE ${outcome} = 'open') AS open,
              total(${amount} - ${partial}) FILTER (WHERE ${outcome} = 'open') AS open_amount_yen,
              count(*) FILTER (WHERE ${outcome} = 'won') AS won,
              total(CASE WHEN ${outcome} = 'won' THEN ${amount} ELSE ${partial} END) AS won_amount_yen,
              count(*) FILTER (WHERE ${outcome} = 'lost') AS lost,
              total(${amount}) FILTER (WHERE ${outcome} = 'lost') AS lost_amount_yen
            FROM (${props.campaigns}) branch
            LEFT JOIN ${opportunities} current ON json_extract(current.snapshot_json, '$.campaign_id') = branch.id
              AND current.revision = (SELECT max(latest.revision) FROM ${opportunities} latest WHERE latest.record_id = current.record_id)
              AND json_extract(current.snapshot_json, '$.status') IS NOT 'cancelled'
            LEFT JOIN ${stages} stage ON stage.record_id = json_extract(current.snapshot_json, '$.stage_id')
              AND stage.revision = 1
            GROUP BY branch.root`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return new Map(
      (result?.results ?? []).map((item) => {
        const row = rowSchema.parse(item)

        return [row.campaign_id, omitKeys(row, ["campaign_id"])]
      }),
    )
  }
}

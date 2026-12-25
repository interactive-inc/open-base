import { sql, type SQL } from "drizzle-orm"
import { campaignRevisions as campaigns } from "@open-base/core/database/schema/marketing/campaign"

type Props = Readonly<{ ids: readonly string[] }>

/**
 * 渡したキャンペーン（`root`）と、その集計に含めるキャンペーン（`id`）の組を選ぶ副問い合わせ。自分と、下に置いたキャンペーンを
 * 何段でも含める。名簿の人数、商談の数、商談の一覧が、同じ範囲を数えるために使う。
 */
export class CampaignBranchesSql {
  execute(props: Props): SQL {
    return sql`WITH RECURSIVE placed(root, id) AS (
        SELECT value, value FROM json_each(${JSON.stringify(props.ids)})
        UNION
        SELECT placed.root, child.record_id FROM placed
        JOIN ${campaigns} child ON json_extract(child.snapshot_json, '$.parent_id') = placed.id
        WHERE child.revision = (SELECT max(latest.revision) FROM ${campaigns} latest WHERE latest.record_id = child.record_id)
      )
      SELECT root, id FROM placed`
  }
}

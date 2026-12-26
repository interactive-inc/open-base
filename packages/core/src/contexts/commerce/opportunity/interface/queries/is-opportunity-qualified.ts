import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  opportunityCatalogRevisions as opportunities,
  opportunityStageRevisions as stages,
} from "@open-base/core/database/schema/commerce/opportunity"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  customer: string
}>

/**
 * 商談がその顧客のもので、見積を出せるか。取り消しておらず、失注の段階にいなければ出せる。終わりの種類は変わらないので、段階の
 * 最初の版で読む。
 */
export class IsOpportunityQualified {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
   SELECT json_extract(stage.snapshot_json,'$.outcome') != 'lost'
   AND json_extract(opportunity.snapshot_json,'$.status') IS NOT 'cancelled'
   AND json_extract(opportunity.snapshot_json,'$.customer_id')=${props.customer}
   FROM ${opportunities} opportunity
   JOIN ${stages} stage ON stage.record_id=json_extract(opportunity.snapshot_json,'$.stage_id') AND stage.revision=1
   WHERE opportunity.record_id=${props.id} ORDER BY opportunity.revision DESC LIMIT 1
 ) IS 1`,
    )
  }
}

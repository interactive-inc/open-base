import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { fixedAssetDepreciations as depreciations } from "@open-base/core/database/schema/accounting/fixed-asset/fixed-assets"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  fiscalYearStartsOn: string
  addingYen: number
  capYen: number
}>

/** 特例の上限を、保存の時の合計で確かめる文。同時に記録しても上限を超えない。 */
export class SmallAssetCapAdapter {
  constructor(private readonly c: Context) {}

  requireWithin(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT coalesce(sum(amount_yen), 0) FROM ${depreciations}
        WHERE fiscal_starts_on = ${props.fiscalYearStartsOn} AND method = 'immediate_sme') + ${props.addingYen} <= ${props.capYen}`,
    )
  }
}

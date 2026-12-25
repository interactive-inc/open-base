import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { quotationCatalogRevisions as quotations } from "@open-base/core/database/schema/commerce/quotation"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ id: string; revision: number }>

/** 見積のその版が記録されているか。金額と中身は返さない。 */
export class HasQuotationRevision {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${quotations}
      WHERE ${quotations.recordId} = ${props.id} AND ${quotations.revision} = ${props.revision})`,
    )
  }
}

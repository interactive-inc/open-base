import { AreOfferingsActive } from "@open-base/core/catalog/offering/interface/queries/are-offerings-active"
import { IsOpportunityQualified } from "@open-base/core/commerce/opportunity/interface/queries/is-opportunity-qualified"
import { QuotationChangeValue } from "@open-base/core/commerce/quotation/domain/values/quotation-change.value"
import { quotationCatalogRevisions as quotations } from "@open-base/core/database/schema/commerce/quotation"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { desc, eq } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"

type Props = Readonly<{
  id: string
  revision: number
  today: string
}>

/**
 * 見積の版が期限内の最新で、取引先が有効、商談が見積を出せる段階にあり、商品を今日も提供しているか。名前や価格は見積を
 * 出した時点の約束なので、後で直した今の値とは比べない。
 */
export class IsQuotationCurrent {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    const latest = await toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ revision: quotations.revision, snapshot_json: quotations.snapshotJson })
        .from(quotations)
        .where(eq(quotations.recordId, props.id))
        .orderBy(desc(quotations.revision))
        .limit(1),
    ).first<{ revision: number; snapshot_json: string }>()

    if (!latest || latest.revision !== props.revision) {
      return false
    }

    const quotation = new QuotationChangeValue(JSON.parse(latest.snapshot_json))

    if (quotation.valid_through < props.today) {
      return false
    }

    const checks = await Promise.all([
      new IsPartyActive(this.c).execute({
        id: quotation.customer_id,
        role: "customer",
        date: props.today,
      }),
      new IsOpportunityQualified(this.c).execute({
        id: quotation.opportunity_id,
        customer: quotation.customer_id,
      }),
      new AreOfferingsActive(this.c).execute({
        ids: quotation.lines.map((line) => line.offering_id),
        date: props.today,
      }),
    ])

    return checks.every((passed) => passed)
  }
}

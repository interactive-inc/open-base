import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  inquiryErasures as erasures,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

/** 指す記録の種類ごとの項目。束縛した値で渡すと索引が使われないので、文に直に書く。 */
const reference = {
  lead: sql`'$.lead_id'`,
  opportunity: sql`'$.opportunity_id'`,
} as const

type Props = Readonly<{ type: keyof typeof reference; id: string }>

/**
 * リードか商談を、どれかの問い合わせの最新の版が指しているか。指し直すか外した問い合わせの前の版は数えない。内容を消去した
 * 問い合わせも、版を足して外すことができないので数えない。
 */
export class IsReferencedByInquiries {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${inquiries} current
      WHERE json_extract(current.snapshot_json, ${reference[props.type]}) = ${props.id}
        AND current.revision = (SELECT max(v.revision) FROM ${inquiries} v WHERE v.record_id = current.record_id)
        AND NOT EXISTS (SELECT 1 FROM ${erasures} WHERE ${erasures.inquiryId} = current.record_id))`,
    )
  }
}

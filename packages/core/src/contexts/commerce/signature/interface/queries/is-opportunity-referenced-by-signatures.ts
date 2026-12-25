import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { signatureRevisions as signatures } from "@open-base/core/database/schema/commerce/signature"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ opportunityId: string }>

/** 署名の記録のどれかの版が商談を指しているか。準備の間に指す先を替えた記録も、前の版が残るので数える。 */
export class IsOpportunityReferencedBySignatures {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${signatures}
        WHERE json_extract(snapshot_json, '$.subject.id') = ${props.opportunityId}
          AND json_extract(snapshot_json, '$.subject.type') = 'opportunity')`,
    )
  }
}

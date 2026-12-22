import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  privacyProvisionRevisions as provisions,
  privacyRequestActions as actions,
  privacyRequestRevisions as requests,
} from "@open-base/core/database/schema/compliance/privacy/privacy"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

const counterparty = {
  person: "$.counterparty.person_id",
  organization: "$.counterparty.organization_id",
} as const

type Props = Readonly<{ type: keyof typeof counterparty; id: string }>

/** 社外の人物か組織を、個人情報の請求か第三者提供の記録のどれかの版が、請求者、訂正の対象、提供の相手、本人として指しているか。 */
export class IsPartyReferencedByPrivacyRecords {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    const provided = sql`EXISTS (SELECT 1 FROM ${provisions}
    WHERE json_extract(${provisions.snapshotJson}, ${counterparty[props.type]}) = ${props.id})`

    if (props.type === "organization") {
      return checkCondition(this.c.env.DB, provided)
    }

    return checkCondition(
      this.c.env.DB,
      sql`${provided}
    OR EXISTS (SELECT 1 FROM ${requests}
      WHERE json_extract(${requests.snapshotJson}, '$.requester.person_id') = ${props.id})
    OR EXISTS (SELECT 1 FROM ${actions}
      WHERE json_extract(${actions.snapshotJson}, '$.action.target.person_id') = ${props.id})
    OR EXISTS (SELECT 1 FROM ${provisions}, json_each(${provisions.snapshotJson}, '$.subjects') subject
      WHERE json_extract(subject.value, '$.person_id') = ${props.id})`,
    )
  }
}

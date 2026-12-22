import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  privacyProvisionRevisions as provisions,
  privacyRequestActions as actions,
  privacyRequestRevisions as requests,
} from "@open-base/core/database/schema/compliance/privacy/privacy"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const counterparty = {
  person: "$.counterparty.person_id",
  organization: "$.counterparty.organization_id",
} as const

type Props = Readonly<{ type: keyof typeof counterparty; id: string }>

/**
 * 社外の人物か組織を消すときに、削除と同じバッチで個人情報の請求と第三者提供の記録の参照を検査する。請求者、訂正の対象、
 * 提供の相手と本人のどの版も指していなければ通し、一つでも指していれば全体を取り消す。これらは権利への対応の証拠なので、
 * 指された人物と組織は残す。
 */
export class RequirePartyUnreferencedByPrivacyRecords {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    const provided = sql`NOT EXISTS (SELECT 1 FROM ${provisions}
    WHERE json_extract(${provisions.snapshotJson}, ${counterparty[props.type]}) = ${props.id})`

    if (props.type === "organization") {
      return batchGuard(this.c.env.DB, provided)
    }

    return batchGuard(
      this.c.env.DB,
      sql`${provided}
    AND NOT EXISTS (SELECT 1 FROM ${requests}
      WHERE json_extract(${requests.snapshotJson}, '$.requester.person_id') = ${props.id})
    AND NOT EXISTS (SELECT 1 FROM ${actions}
      WHERE json_extract(${actions.snapshotJson}, '$.action.target.person_id') = ${props.id})
    AND NOT EXISTS (SELECT 1 FROM ${provisions}, json_each(${provisions.snapshotJson}, '$.subjects') subject
      WHERE json_extract(subject.value, '$.person_id') = ${props.id})`,
    )
  }
}

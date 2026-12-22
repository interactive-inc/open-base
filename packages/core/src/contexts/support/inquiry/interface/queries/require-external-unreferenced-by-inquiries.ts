import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  inquiryLinkRevisions as links,
  inquiryRevisions as inquiries,
} from "@open-base/core/database/schema/support/inquiry/inquiries"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const requester = {
  person: "$.requester.person_id",
  organization: "$.requester.organization_id",
  contact: "$.requester.contact_id",
  counterparty: "$.requester.counterparty_id",
} as const
const target = { person: "$.target.person_id", organization: "$.target.organization_id" } as const

type Props = Readonly<{ type: keyof typeof requester; id: string }>

/**
 * 社外の人物、組織、連絡先、取引先を消すときに、削除と同じバッチで問い合わせの相手と結び付けの参照を検査する。問い合わ
 * せと結び付けのどの版も指していなければ通し、一つでも指していれば全体を取り消す。
 */
export class RequireExternalUnreferencedByInquiries {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    const linked =
      props.type === "person" || props.type === "organization"
        ? sql` AND NOT EXISTS (SELECT 1 FROM ${links}
          WHERE json_extract(${links.snapshotJson}, ${target[props.type]}) = ${props.id})`
        : sql``

    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${inquiries}
      WHERE json_extract(${inquiries.snapshotJson}, ${requester[props.type]}) = ${props.id})${linked}`,
    )
  }
}

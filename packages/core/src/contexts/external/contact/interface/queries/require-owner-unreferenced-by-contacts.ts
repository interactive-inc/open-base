import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

const paths = {
  person: "$.owner.person_id",
  affiliation: "$.owner.affiliation_id",
  organization: "$.owner.organization_id",
  department: "$.owner.department_id",
} as const

type Props = Readonly<{ type: keyof typeof paths; id: string }>

/**
 * 社外の人物、所属、組織、部署を消すときに、削除と同じバッチで連絡先の持ち主の参照を検査する。連絡先のどの版も持ち主と
 * していなければ通し、一つでもしていれば全体を取り消す。組織の部署の連絡先は組織も指すので、組織の検査に入る。
 */
export class RequireOwnerUnreferencedByContacts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${contacts}
      WHERE json_extract(${contacts.snapshotJson}, ${paths[props.type]}) = ${props.id})`,
    )
  }
}

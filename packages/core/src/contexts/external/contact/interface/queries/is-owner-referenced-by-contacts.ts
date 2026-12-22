import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact/contacts"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

const paths = {
  person: "$.owner.person_id",
  affiliation: "$.owner.affiliation_id",
  organization: "$.owner.organization_id",
  department: "$.owner.department_id",
} as const

type Props = Readonly<{ type: keyof typeof paths; id: string }>

/** 社外の人物、所属、組織、部署を、連絡先のどれかの版が持ち主にしているか。組織の部署の連絡先は組織も指すので、組織の確認に入る。 */
export class IsOwnerReferencedByContacts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${contacts}
      WHERE json_extract(${contacts.snapshotJson}, ${paths[props.type]}) = ${props.id})`,
    )
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

/** 持ち主の識別子。JSON の項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
const owners = {
  person: sql`json_extract(${contacts.snapshotJson}, '$.owner.person_id')`,
  affiliation: sql`json_extract(${contacts.snapshotJson}, '$.owner.affiliation_id')`,
  organization: sql`json_extract(${contacts.snapshotJson}, '$.owner.organization_id')`,
  department: sql`json_extract(${contacts.snapshotJson}, '$.owner.department_id')`,
}

type Props = Readonly<{ type: keyof typeof owners; id: string }>

/** 社外の人物、所属、組織、部署を、連絡先のどれかの版が持ち主にしているか。組織の部署の連絡先は組織も指すので、組織の確認に入る。 */
export class IsOwnerReferencedByContacts {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${contacts} WHERE ${owners[props.type]} = ${props.id})`,
    )
  }
}

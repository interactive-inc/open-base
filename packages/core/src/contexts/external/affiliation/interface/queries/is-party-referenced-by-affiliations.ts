import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

/** 所属が指す識別子。JSON の項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
const parties = {
  person: sql`json_extract(${affiliations.snapshotJson}, '$.person_id')`,
  organization: sql`json_extract(${affiliations.snapshotJson}, '$.organization_id')`,
  department: sql`json_extract(${affiliations.snapshotJson}, '$.department_id')`,
}

type Props = Readonly<{ type: keyof typeof parties; id: string }>

/** 社外の人物、組織、部署を、所属のどれかの版が指しているか。 */
export class IsPartyReferencedByAffiliations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${affiliations} WHERE ${parties[props.type]} = ${props.id})`,
    )
  }
}

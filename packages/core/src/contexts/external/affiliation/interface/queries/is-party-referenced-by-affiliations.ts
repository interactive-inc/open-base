import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation/affiliations"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

const paths = {
  person: "$.person_id",
  organization: "$.organization_id",
  department: "$.department_id",
} as const

type Props = Readonly<{ type: keyof typeof paths; id: string }>

/** 社外の人物、組織、部署を、所属のどれかの版が指しているか。 */
export class IsPartyReferencedByAffiliations {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${affiliations}
      WHERE json_extract(${affiliations.snapshotJson}, ${paths[props.type]}) = ${props.id})`,
    )
  }
}

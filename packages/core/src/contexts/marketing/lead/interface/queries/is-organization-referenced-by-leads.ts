import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { leadRevisions as leads } from "@open-base/core/database/schema/marketing/lead"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ organizationId: string }>

/** 社外の組織を、リードのどれかの版が指しているか。 */
export class IsOrganizationReferencedByLeads {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${leads}
      WHERE json_extract(${leads.snapshotJson}, '$.organization_id') = ${props.organizationId})`,
    )
  }
}

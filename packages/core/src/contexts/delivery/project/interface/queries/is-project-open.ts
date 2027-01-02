import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRecords, projectRevisions } from "@open-base/core/database/schema/delivery/project"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  projectId: string
}>

/** 案件の最新の版が、予定か進行中か。無い案件と、完了か取消の案件を区別しない。 */
export class IsProjectOpen {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (
    SELECT 1 FROM ${projectRecords} record JOIN ${projectRevisions} latest ON latest.record_id = record.id
    WHERE record.id = ${props.projectId} AND record.kind = 'project' AND record.id NOT IN (${new HiddenProjectIdsSql().execute({ employeeId: this.c.var.revisions.employeeId })})
      AND latest.revision = (SELECT max(head.revision) FROM ${projectRevisions} head WHERE head.record_id = record.id)
      AND json_extract(latest.snapshot_json, '$.status') IN ('planned', 'active')
  )`,
    )
  }
}

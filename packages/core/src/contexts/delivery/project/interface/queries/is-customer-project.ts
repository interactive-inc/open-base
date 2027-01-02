import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRecords, projectRevisions } from "@open-base/core/database/schema/delivery/project"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  customerId: string
}>

/**
 * その顧客の、取り消していない案件か。最後の請求と計上は案件が終わった後になるので、完了した案件も真にする。
 */
export class IsCustomerProject {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (
    SELECT 1 FROM ${projectRecords} record JOIN ${projectRevisions} latest ON latest.record_id = record.id
    WHERE record.id = ${props.id} AND record.kind = 'project' AND record.id NOT IN (${new HiddenProjectIdsSql().execute({ employeeId: this.c.var.revisions.employeeId })})
      AND latest.revision = (SELECT max(head.revision) FROM ${projectRevisions} head WHERE head.record_id = record.id)
      AND latest.customer_id = ${props.customerId}
      AND json_extract(latest.snapshot_json, '$.status') != 'cancelled'
  )`,
    )
  }
}

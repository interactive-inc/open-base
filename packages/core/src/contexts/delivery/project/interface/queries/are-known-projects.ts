import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { projectRecords as projects } from "@open-base/core/database/schema/delivery/project"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ ids: readonly string[] }>

/** 渡した案件が全て記録されているか。件数によらず一度に確かめ、案件の内容は返さない。 */
export class AreKnownProjects {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.ids)}) wanted
      WHERE NOT EXISTS (SELECT 1 FROM ${projects} WHERE ${projects.id} = wanted.value AND ${projects.kind} = 'project' AND ${projects.id} NOT IN (${new HiddenProjectIdsSql().execute({ employeeId: this.c.var.revisions.employeeId })})))`,
    )
  }
}

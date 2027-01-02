import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { expenseRevisions as revisions } from "@open-base/core/database/schema/accounting/expense"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ projectId: string }>

/** 経費のどれかの版の明細が、案件を指しているか。 */
export class IsProjectReferencedByExpenses {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${revisions} recorded, json_each(recorded.snapshot_json, '$.lines') line
        WHERE json_extract(line.value, '$.project_id') = ${props.projectId})`,
    )
  }
}

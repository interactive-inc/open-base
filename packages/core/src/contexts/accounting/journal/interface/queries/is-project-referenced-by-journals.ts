import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { journalEntryRevisions as revisions } from "@open-base/core/database/schema/accounting/journal"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{ projectId: string }>

/** 仕訳のどれかの版の行が、案件を指しているか。 */
export class IsProjectReferencedByJournals {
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

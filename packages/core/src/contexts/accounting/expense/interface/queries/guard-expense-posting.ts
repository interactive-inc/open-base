import type { Context } from "@open-base/core/lib/database/execution-context"
import { expenseRevisions as records } from "@open-base/core/database/schema/accounting/expense"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { sql } from "drizzle-orm"

type Props = Readonly<{ record_id: string; revision: number }>

/** 元の版を取り消した後に、その版から作った仕訳の下書きを計上してはならない。 */
export class GuardExpensePosting {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${records}
      WHERE record_id=${props.record_id} AND revision>${props.revision} AND json_extract(snapshot_json,'$.status')='voided')`,
    )
  }
}

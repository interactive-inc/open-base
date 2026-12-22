import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{ type: "organization" | "person"; id: string }>

/**
 * 社外の組織か人物を消すときに、削除と同じバッチで取引先の主体の参照を検査する。取引先のどの版も主体として指していな
 * ければ通し、一つでも指していれば全体を取り消す。
 */
export class RequireSubjectUnreferencedByCounterparties {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${counterparties}
      WHERE json_extract(${counterparties.snapshotJson}, '$.subject.type') = ${props.type}
        AND json_extract(${counterparties.snapshotJson}, '$.subject.id') = ${props.id})`,
    )
  }
}

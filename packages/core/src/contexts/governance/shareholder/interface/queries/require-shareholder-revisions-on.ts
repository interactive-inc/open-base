import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, desc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { shareholderRevisions as shareholders } from "@open-base/core/database/schema/governance/shareholder/shareholders"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  entries: ReadonlyArray<Readonly<{ shareholder_id: string; revision: number }>>
  on: string
}>

/**
 * 固定した記載の版が、保存の時にもその日に有効な最後の版であることを、参照を残す保存と同じバッチで確かめる文。読んだ後に
 * 同じ日に有効な版が足されていれば、バッチ全体を取り消す。
 */
export class RequireShareholderRevisionsOn {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    const latest = new QueryBuilder()
      .select({ revision: shareholders.revision })
      .from(shareholders)
      .where(
        and(
          eq(shareholders.recordId, sql`json_extract(entry.value, '$.shareholder_id')`),
          sql`json_extract(${shareholders.snapshotJson}, '$.effective_on') <= ${props.on}`,
        ),
      )
      .orderBy(desc(shareholders.revision))
      .limit(1)

    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM json_each(${JSON.stringify(props.entries)}) entry
      WHERE json_extract(entry.value, '$.revision') IS NOT (${latest}))`,
    )
  }
}

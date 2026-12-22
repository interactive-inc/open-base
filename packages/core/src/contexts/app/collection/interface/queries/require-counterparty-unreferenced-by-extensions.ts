import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { collectionRecords as records } from "@open-base/core/database/schema/app/collection/collections"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  counterpartyId: string
}>

/**
 * 取引先を消すときに、削除と同じバッチで取引先の追加の項目（`ext:customer`）の記録を検査する。取引先に追加の項目の
 * 記録が無ければ通し、あれば全体を取り消す。
 */
export class RequireCounterpartyUnreferencedByExtensions {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(records)
        .where(
          and(eq(records.appId, "ext:customer"), eq(records.recordId, props.counterpartyId)),
        )}`,
    )
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { collectionRecords as records } from "@open-base/core/database/schema/app/collection/collections"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  counterpartyId: string
}>

/** 取引先に追加の項目（`ext:customer`）の記録があるか。 */
export class IsCounterpartyReferencedByExtensions {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(records)
        .where(
          and(eq(records.appId, "ext:customer"), eq(records.recordId, props.counterpartyId)),
        )}`,
    )
  }
}

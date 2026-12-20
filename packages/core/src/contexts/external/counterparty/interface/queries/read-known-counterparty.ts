import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 取引先が記録されているかを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireKnownCounterparty` が
 * 保存と同じバッチで守る。名称と役割は返さない。
 */
export async function isKnownCounterparty(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  id: string,
) {
  const [result] = await c.db.batch([
    toD1Statement(
      c.db,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(counterparties)
        .where(eq(counterparties.recordId, id))
        .limit(1),
    ),
    ...c.guards,
  ])
  return (result?.results.length ?? 0) > 0
}

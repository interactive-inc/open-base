import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation/affiliations"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 所属が記録されているかを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireKnownAffiliation` が
 * 保存と同じバッチで守る。所属の内容は返さない。
 */
export async function isKnownAffiliation(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  id: string,
) {
  const [result] = await c.db.batch([
    toD1Statement(
      c.db,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(affiliations)
        .where(eq(affiliations.recordId, id))
        .limit(1),
    ),
    ...c.guards,
  ])
  return (result?.results.length ?? 0) > 0
}

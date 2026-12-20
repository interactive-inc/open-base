import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { personRevisions as people } from "@open-base/core/database/schema/external/person/people"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 人物が記録されているかを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireKnownPerson` が保存と
 * 同じバッチで守る。氏名は返さない。
 */
export async function isKnownPerson(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  id: string,
) {
  const [result] = await c.db.batch([
    toD1Statement(
      c.db,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(people)
        .where(eq(people.recordId, id))
        .limit(1),
    ),
    ...c.guards,
  ])
  return (result?.results.length ?? 0) > 0
}

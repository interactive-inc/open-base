import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { personRevisions as people } from "@open-base/core/database/schema/external/person/people"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const revisionOf = (id: string, revision: number) =>
  new QueryBuilder()
    .select({ one: sql<number>`1` })
    .from(people)
    .where(and(eq(people.recordId, id), eq(people.revision, revision)))

/**
 * 人物のある版が記録されているかを読む。他の業務が、人物の操作で訂正した版を参照として残す前に使う。氏名は返さない。
 */
export async function hasPersonRevision(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  id: string,
  revision: number,
) {
  const [result] = await c.db.batch([
    toD1Statement(c.db, revisionOf(id, revision).limit(1)),
    ...c.guards,
  ])
  return (result?.results.length ?? 0) > 0
}

/** 人物のある版が記録されていることを、参照を残す保存と同じバッチで確かめる文。 */
export function requirePersonRevision(db: D1Database, id: string, revision: number) {
  return batchGuard(db, sql`EXISTS ${revisionOf(id, revision)}`)
}

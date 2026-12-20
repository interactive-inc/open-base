import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openProjectSql } from "@open-base/core/work/project/infrastructure/repositories/lib/open-project-sql"

/**
 * 案件が予定か進行中かを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireOpenProject` が保存と同じ
 * バッチで守る。案件の内容は返さない。
 */
export async function readOpenProject(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  projectId: string,
) {
  const [result] = await c.db.batch<{ open: number }>([
    toD1Statement(c.db, sql`SELECT ${openProjectSql(projectId)} AS open`),
    ...c.guards,
  ])
  return result?.results[0]?.open === 1
}

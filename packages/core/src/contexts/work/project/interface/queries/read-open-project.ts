import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { openProjectSql } from "@open-base/core/work/project/infrastructure/repositories/lib/open-project-sql"

type Props = Readonly<{
  projectId: string
}>

/**
 * 案件が予定か進行中かを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireOpenProject` が保存と同じ
 * バッチで守る。案件の内容は返さない。
 */
export class ReadOpenProject {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch<{ open: number }>([
        toD1Statement(this.c.env.DB, sql`SELECT ${openProjectSql(props.projectId)} AS open`),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.open === 1
  }
}

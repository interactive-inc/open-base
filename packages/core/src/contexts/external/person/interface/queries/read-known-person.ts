import type { Context } from "@open-base/core/lib/database/execution-context"
import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { personRevisions as people } from "@open-base/core/database/schema/external/person/people"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
}>

/**
 * 人物が記録されているかを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireKnownPerson` が保存と
 * 同じバッチで守る。氏名は返さない。
 */
export class IsKnownPerson {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ one: sql<number>`1` })
            .from(people)
            .where(eq(people.recordId, props.id))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }
}

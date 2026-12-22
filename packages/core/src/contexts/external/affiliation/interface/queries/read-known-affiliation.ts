import type { Context } from "@open-base/core/lib/database/execution-context"
import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation/affiliations"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
}>

/**
 * 所属が記録されているかを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireKnownAffiliation` が
 * 保存と同じバッチで守る。所属の内容は返さない。
 */
export class IsKnownAffiliation {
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
            .from(affiliations)
            .where(eq(affiliations.recordId, props.id))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }
}

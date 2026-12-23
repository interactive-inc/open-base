import type { Context } from "@open-base/core/lib/database/execution-context"
import { personRevisions as people } from "@open-base/core/database/schema/external/person"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
  revision: number
}>

/**
 * 人物のある版が記録されているかを読む。他の業務が、人物の操作で訂正した版を参照として残す前に使う。氏名は返さない。
 */
export class HasPersonRevision {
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
            .where(and(eq(people.recordId, props.id), eq(people.revision, props.revision)))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }
}

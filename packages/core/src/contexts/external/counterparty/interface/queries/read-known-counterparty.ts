import type { Context } from "@open-base/core/lib/database/execution-context"
import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
}>

/**
 * 取引先が記録されているかを読む。保存の前に失敗の理由を返すための読み取りで、原子性は `requireKnownCounterparty` が
 * 保存と同じバッチで守る。名称と役割は返さない。
 */
export class IsKnownCounterparty {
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
            .from(counterparties)
            .where(eq(counterparties.recordId, props.id))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }
}

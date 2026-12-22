import type { Context } from "@open-base/core/lib/database/execution-context"
import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { personRevisions as people } from "@open-base/core/database/schema/external/person/people"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
}>

/**
 * 他の業務が人物を指すときに、保存と同じバッチで人物が記録されていることを確かめる。利用停止の人物も過去の記録を
 * 残すために指せる。氏名は読まない。
 */
export class RequireKnownPerson {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(people)
        .where(eq(people.recordId, props.id))}`,
    )
  }
}

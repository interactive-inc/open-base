import type { Context } from "@open-base/core/lib/database/execution-context"
import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { affiliationRevisions as affiliations } from "@open-base/core/database/schema/external/affiliation/affiliations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
}>

/**
 * 他の業務が所属を指すときに、保存と同じバッチで所属が記録されていることを確かめる。終わった所属も過去の記録を
 * 残すために指せる。人物、組織、期間は読まない。
 */
export class RequireKnownAffiliation {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(affiliations)
        .where(eq(affiliations.recordId, props.id))}`,
    )
  }
}

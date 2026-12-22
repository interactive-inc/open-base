import type { Context } from "@open-base/core/lib/database/execution-context"
import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { organizationRevisions as organizations } from "@open-base/core/database/schema/external/organization/organizations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
}>

/**
 * 他の業務が組織を指すときに、保存と同じバッチで組織が記録されていることを確かめる。利用停止の組織も過去の記録を
 * 残すために指せる。組織の版は消さないので、記録の有無だけを見る。
 */
export class RequireKnownOrganization {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(organizations)
        .where(eq(organizations.recordId, props.id))}`,
    )
  }
}

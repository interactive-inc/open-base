import { eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { organizationRevisions as organizations } from "@open-base/core/database/schema/external/organization/organizations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

/**
 * 他の業務が組織を指すときに、保存と同じバッチで組織が記録されていることを確かめる。利用停止の組織も過去の記録を
 * 残すために指せる。組織の版は消さないので、記録の有無だけを見る。
 */
export function requireKnownOrganization(db: D1Database, id: string) {
  return batchGuard(
    db,
    sql`EXISTS ${new QueryBuilder()
      .select({ one: sql`1` })
      .from(organizations)
      .where(eq(organizations.recordId, id))}`,
  )
}

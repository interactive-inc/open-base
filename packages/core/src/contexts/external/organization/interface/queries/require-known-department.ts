import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { organizationDepartmentRevisions as departments } from "@open-base/core/database/schema/external/organization/organizations"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  organizationId: string
  id: string
}>

/**
 * 他の業務が部署を指すときに、保存と同じバッチで部署がその組織に記録されていることを確かめる。部署の組織は最初の版
 * から変えないので、最初の版で組織を照合する。
 */
export class RequireKnownDepartment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`EXISTS ${new QueryBuilder()
        .select({ one: sql`1` })
        .from(departments)
        .where(
          and(
            eq(departments.recordId, props.id),
            eq(departments.revision, 1),
            sql`json_extract(${departments.snapshotJson}, '$.organization_id') = ${props.organizationId}`,
          ),
        )}`,
    )
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { desc, eq } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { organizationDepartmentRevisions as departments } from "@open-base/core/database/schema/external/organization/organizations"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  organizationId: string
  id: string
}>

/**
 * 部署が存在した期間を、最新の版で読む。他の業務が部署を指す記録の期間を確かめるのに使う。部署が別の組織にあるか
 * 記録が無ければ null を返す。名称と親の部署は返さない。読んだ版は `requireDepartmentRevision` で保存と同じバッチで
 * 確かめる。
 */
export class ReadDepartmentPeriods {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(
    props: Props,
  ): Promise<Readonly<{ revision: number; periods: ReadonlyArray<HalfOpenPeriod> }> | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: departments.revision, snapshot_json: departments.snapshotJson })
            .from(departments)
            .where(eq(departments.recordId, props.id))
            .orderBy(desc(departments.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    if (!row) {
      return null
    }

    const department = OrganizationChangeValue.departmentCommandSchema.parse(
      JSON.parse(row.snapshot_json),
    )

    if (department.organization_id !== props.organizationId) {
      return null
    }

    return {
      revision: row.revision,
      periods: department.periods.map(
        (period) => new HalfOpenPeriod({ startsOn: period.starts_on, endsOn: period.ends_on }),
      ),
    }
  }
}

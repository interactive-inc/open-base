import { desc, eq } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { organizationDepartmentRevisions as departments } from "@open-base/core/database/schema/external/organization/organizations"
import { departmentCommandSchema } from "@open-base/core/external/organization/domain/organization-command"
import type { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 部署が存在した期間を、最新の版で読む。他の業務が部署を指す記録の期間を確かめるのに使う。部署が別の組織にあるか
 * 記録が無ければ null を返す。名称と親の部署は返さない。読んだ版は `requireDepartmentRevision` で保存と同じバッチで
 * 確かめる。
 */
export async function readDepartmentPeriods(
  c: Readonly<{ db: D1Database; guards: ReadonlyArray<D1PreparedStatement> }>,
  organizationId: string,
  id: string,
): Promise<Readonly<{ revision: number; periods: ReadonlyArray<HalfOpenPeriod> }> | null> {
  const [result] = await c.db.batch<{ revision: number; snapshot_json: string }>([
    toD1Statement(
      c.db,
      new QueryBuilder()
        .select({ revision: departments.revision, snapshot_json: departments.snapshotJson })
        .from(departments)
        .where(eq(departments.recordId, id))
        .orderBy(desc(departments.revision))
        .limit(1),
    ),
    ...c.guards,
  ])
  const row = result?.results[0]
  if (!row) return null
  const department = departmentCommandSchema.parse(JSON.parse(row.snapshot_json))
  if (department.organization_id !== organizationId) return null
  return {
    revision: row.revision,
    periods: department.periods.map((period) => ({
      startsOn: period.starts_on,
      endsOn: period.ends_on,
    })),
  }
}

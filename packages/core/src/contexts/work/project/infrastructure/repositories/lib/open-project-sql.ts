import { sql } from "drizzle-orm"
import {
  projectRecords,
  projectRevisions,
} from "@open-base/core/database/schema/work/project/projects"

/** 案件を締めていない状態。完了と取消を締めた状態とする。 */
export const OPEN_PROJECT_STATUSES = ["planned", "active"] as const

/** 案件の最新の版が、予定か進行中の案件か。無い案件と締めた案件を区別しない。 */
export function openProjectSql(projectId: string) {
  return sql`EXISTS (
    SELECT 1 FROM ${projectRecords} record JOIN ${projectRevisions} latest ON latest.record_id = record.id
    WHERE record.id = ${projectId} AND record.kind = 'project'
      AND latest.revision = (SELECT max(head.revision) FROM ${projectRevisions} head WHERE head.record_id = record.id)
      AND json_extract(latest.snapshot_json, '$.status') IN (${sql.join(
        OPEN_PROJECT_STATUSES.map((status) => sql`${status}`),
        sql`, `,
      )})
  )`
}

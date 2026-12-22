import { sql, type SQL } from "drizzle-orm"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import { latestObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/latest-objective-sql"
import { objectiveManagerSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/objective-manager-sql"

/**
 * 目標の最新の版の閲覧の範囲に、読む人が入るか。`canViewObjective` と同じ条件で、範囲は最新の版で決める。
 * 主務の組織が無い人は、組織の範囲には入らない。
 */
export function visibleObjectiveSql(objectiveId: SQL, viewer: ObjectiveViewer) {
  return latestObjectiveSql(
    objectiveId,
    sql`(${objectiveManagerSql(viewer.employeeId)}
      OR EXISTS (SELECT 1 FROM json_each(scope.snapshot_json, '$.visibility.viewer_ids') named
        WHERE named.value = ${viewer.employeeId})
      OR (json_extract(scope.snapshot_json, '$.visibility.organization') = 1
        AND json_extract(scope.snapshot_json, '$.organization_id') = ${viewer.organizationUnitId}))`,
  )
}

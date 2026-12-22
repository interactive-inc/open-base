import { sql } from "drizzle-orm"
import { objectiveRevisions as objectives } from "@open-base/core/database/schema/goal/objective/objectives"
import type { ObjectiveReference } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"
import { latestObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/latest-objective-sql"
import { visibleObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/visible-objective-sql"

/**
 * 参照する目標の版があり、最新の版が有効で、参照する人が閲覧の範囲に入るか。閲覧できない目標は、無い目標と区別しない。
 */
export function referencedObjectiveSql(reference: ObjectiveReference, viewer: ObjectiveViewer) {
  const id = sql`${reference.id}`
  return sql`EXISTS (SELECT 1 FROM ${objectives} WHERE record_id = ${reference.id} AND revision = ${reference.revision})
    AND ${latestObjectiveSql(id, sql`json_extract(scope.snapshot_json, '$.status') = 'active'`)}
    AND ${visibleObjectiveSql(id, viewer)}`
}

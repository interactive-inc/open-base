import { type ObjectiveReference } from "@open-base/core/goal/objective/domain/values/objective-change.value"
import { sql, type SQL } from "drizzle-orm"
import { objectiveRevisions as objectives } from "@open-base/core/database/schema/goal/objective/objectives"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/services/objective-visibility.service"

/** 目標の最新の版。別名 `scope` で参照する。 */
const latest = (objectiveId: SQL, condition: SQL) =>
  sql`EXISTS (SELECT 1 FROM ${objectives} scope WHERE scope.record_id = ${objectiveId}
    AND scope.revision = (SELECT max(head.revision) FROM ${objectives} head WHERE head.record_id = scope.record_id)
    AND ${condition})`

const manages = (employeeId: string) =>
  sql`(json_extract(scope.snapshot_json, '$.created_by') = ${employeeId}
    OR json_extract(scope.snapshot_json, '$.owner_id') = ${employeeId})`

/**
 * 目標の最新の版の閲覧の範囲に、読む人が入るか。`canViewObjective` と同じ条件で、範囲は最新の版で決める。
 * 主務の組織が無い人は、組織の範囲には入らない。
 */
export function visibleObjectiveSql(objectiveId: SQL, viewer: ObjectiveViewer) {
  return latest(
    objectiveId,
    sql`(${manages(viewer.employeeId)}
      OR EXISTS (SELECT 1 FROM json_each(scope.snapshot_json, '$.visibility.viewer_ids') named
        WHERE named.value = ${viewer.employeeId})
      OR (json_extract(scope.snapshot_json, '$.visibility.organization') = 1
        AND json_extract(scope.snapshot_json, '$.organization_id') = ${viewer.organizationUnitId}))`,
  )
}

/** 目標の最新の版が有効で、記録する人が登録した人か今の責任者か。`canManageObjective` と同じ条件。 */
export function manageableObjectiveSql(objectiveId: SQL, employeeId: string) {
  return latest(
    objectiveId,
    sql`json_extract(scope.snapshot_json, '$.status') = 'active' AND ${manages(employeeId)}`,
  )
}

/** 記録する人が目標の最新の版の登録した人か今の責任者か。閉じた目標と取り消した目標も含む。削除の検査に使う。 */
export function managedObjectiveSql(objectiveId: SQL, employeeId: string) {
  return latest(objectiveId, manages(employeeId))
}

/** 目標の最新の版が有効か。 */
export function activeObjectiveSql(objectiveId: SQL) {
  return latest(objectiveId, sql`json_extract(scope.snapshot_json, '$.status') = 'active'`)
}

/**
 * 参照する目標の版があり、最新の版が有効で、参照する人が閲覧の範囲に入るか。閲覧できない目標は、無い目標と区別しない。
 */
export function referencedObjectiveSql(reference: ObjectiveReference, viewer: ObjectiveViewer) {
  const id = sql`${reference.id}`
  return sql`EXISTS (SELECT 1 FROM ${objectives} WHERE record_id = ${reference.id} AND revision = ${reference.revision})
    AND ${activeObjectiveSql(id)} AND ${visibleObjectiveSql(id, viewer)}`
}

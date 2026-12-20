import { sql, type SQL } from "drizzle-orm"
import { targetRevisions as targets } from "@open-base/core/database/schema/commerce/target/targets"

/** 目標の最新の版。別名 `scope` で参照する。 */
const latest = (targetId: SQL, condition: SQL) =>
  sql`EXISTS (SELECT 1 FROM ${targets} scope WHERE scope.record_id = ${targetId}
    AND scope.revision = (SELECT max(head.revision) FROM ${targets} head WHERE head.record_id = scope.record_id)
    AND ${condition})`

const manages = (employeeId: string) =>
  sql`(json_extract(scope.snapshot_json, '$.created_by') = ${employeeId}
    OR json_extract(scope.snapshot_json, '$.owner_id') = ${employeeId})`

/**
 * 目標の最新の版の閲覧の範囲に、読む人が入るか。`canViewTarget` と同じ条件で、範囲は最新の版で決める。
 */
export function visibleTargetSql(targetId: SQL, employeeId: string) {
  return latest(
    targetId,
    sql`(${manages(employeeId)}
      OR EXISTS (SELECT 1 FROM json_each(scope.snapshot_json, '$.visibility.viewer_ids') named
        WHERE named.value = ${employeeId})
      OR (json_extract(scope.snapshot_json, '$.scope.kind') = 'employee'
        AND json_extract(scope.snapshot_json, '$.scope.employee_id') = ${employeeId}))`,
  )
}

/** 目標の最新の版が指定の版で、有効で、記録する人が登録した人か今の責任者か。`canManageTarget` と同じ条件。 */
export function manageableTargetSql(targetId: string, revision: number, employeeId: string) {
  return latest(
    sql`${targetId}`,
    sql`scope.revision = ${revision} AND json_extract(scope.snapshot_json, '$.status') = 'active'
      AND ${manages(employeeId)}`,
  )
}

/** 目標の最新の版で、記録する人が登録した人か今の責任者か。状態は問わない。写しを消せる人の条件。 */
export function managedTargetSql(targetId: SQL, employeeId: string) {
  return latest(targetId, manages(employeeId))
}

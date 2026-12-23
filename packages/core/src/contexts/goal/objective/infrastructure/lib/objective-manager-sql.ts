import { sql } from "drizzle-orm"

/** 別名 `scope` の目標の版の、登録した人か責任者か。`canManageObjective` と同じ条件。 */
export function objectiveManagerSql(employeeId: string) {
  return sql`(json_extract(scope.snapshot_json, '$.created_by') = ${employeeId}
    OR json_extract(scope.snapshot_json, '$.owner_id') = ${employeeId})`
}

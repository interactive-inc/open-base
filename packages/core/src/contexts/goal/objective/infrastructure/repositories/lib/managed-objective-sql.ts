import type { SQL } from "drizzle-orm"
import { latestObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/latest-objective-sql"
import { objectiveManagerSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/objective-manager-sql"

/** 記録する人が目標の最新の版の登録した人か今の責任者か。閉じた目標と取り消した目標も含む。削除の検査に使う。 */
export function managedObjectiveSql(objectiveId: SQL, employeeId: string) {
  return latestObjectiveSql(objectiveId, objectiveManagerSql(employeeId))
}

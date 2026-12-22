import { sql, type SQL } from "drizzle-orm"
import { objectiveRevisions as objectives } from "@open-base/core/database/schema/goal/objective/objectives"

/** 目標の最新の版が条件を満たすか。条件は最新の版を別名 `scope` で参照する。 */
export function latestObjectiveSql(objectiveId: SQL, condition: SQL) {
  return sql`EXISTS (SELECT 1 FROM ${objectives} scope WHERE scope.record_id = ${objectiveId}
    AND scope.revision = (SELECT max(head.revision) FROM ${objectives} head WHERE head.record_id = scope.record_id)
    AND ${condition})`
}

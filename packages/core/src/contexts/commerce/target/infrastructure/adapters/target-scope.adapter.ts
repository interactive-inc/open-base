import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { targetRevisions as targets } from "@open-base/core/database/schema/commerce/target"

/** 目標を閲覧できるかを、目標の最新の版で決める条件。目標とその写しの一覧と削除を同じ範囲で絞る。 */
export class TargetScopeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 目標の最新の版の閲覧の範囲に、読む人が入るか。`TargetEntity` の `isVisibleTo` と同じ条件にする。 */
  visibleTo(targetId: SQL, employeeId: string) {
    return sql`EXISTS (SELECT 1 FROM ${targets} scope WHERE scope.record_id = ${targetId}
      AND scope.revision = (SELECT max(head.revision) FROM ${targets} head WHERE head.record_id = scope.record_id)
      AND (json_extract(scope.snapshot_json, '$.created_by') = ${employeeId}
        OR json_extract(scope.snapshot_json, '$.owner_id') = ${employeeId}
        OR EXISTS (SELECT 1 FROM json_each(scope.snapshot_json, '$.visibility.viewer_ids') named
          WHERE named.value = ${employeeId})
        OR (json_extract(scope.snapshot_json, '$.scope.kind') = 'employee'
          AND json_extract(scope.snapshot_json, '$.scope.employee_id') = ${employeeId})))`
  }
}

import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { ObjectiveReference } from "@open-base/core/goal/objective/domain/objective-command"
import type { ObjectiveViewer } from "@open-base/core/goal/objective/domain/policies/objective-visibility.policy"
import { referencedObjectiveSql } from "@open-base/core/goal/objective/infrastructure/repositories/lib/objective-scope-sql"

/**
 * 他の業務が上位の目標を参照するときに、保存と同じバッチで目標を検査する。指定の版があり、最新の版が有効で、
 * 参照する人がその目標の閲覧の範囲に入らなければ全体を取り消す。閲覧できない目標は、無い目標と区別しない。
 */
export function requireVisibleObjective(
  db: D1Database,
  reference: ObjectiveReference,
  viewer: ObjectiveViewer,
) {
  return batchGuard(db, referencedObjectiveSql(reference, viewer))
}
